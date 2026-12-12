import { logger } from '@librechat/data-schemas';
import { Constants } from 'librechat-data-provider';
import type {
  IUser,
  AppConfig,
  AuditMetadata,
  RecordAuditEntryInput,
} from '@librechat/data-schemas';
import type { HookCallback, BaseHookInput, PermissionDeniedHookInput } from '@librechat/agents';
import type { Agents } from 'librechat-data-provider';
import type { RecordAuditEntry } from '~/admin/audit';
import { getSafeErrorMetadata } from '~/utils/errors';

/** Upper bound on argument key names recorded per call, and on their joined length. */
const MAX_KEYS = 20;
const MAX_KEYS_LENGTH = 400;

/** The person a run acts for, as the audit trail names them. */
export interface AuditPerson {
  id: string;
  name: string;
  tenantId?: string;
}

/** Names the person as admin audit entries do: display name, then username, then email. */
export function toAuditPerson(
  user: { id?: string; name?: string; username?: string; email?: string; tenantId?: string },
  tenantId?: string,
): AuditPerson | null {
  if (!user.id) {
    return null;
  }
  return {
    id: user.id,
    name: user.name || user.username || user.email || user.id,
    tenantId: tenantId ?? user.tenantId,
  };
}

/** Whether the deployment asked for agent tool calls in the audit log. */
export function isToolAuditEnabled(config?: { audit?: { toolCalls?: boolean } } | null): boolean {
  return config?.audit?.toolCalls === true;
}

/** Splits `tool_mcp_server` into the tool and the MCP server it came from. */
export function splitToolName(name: string): { tool: string; server?: string } {
  if (typeof name !== 'string') {
    return { tool: 'unknown' };
  }
  const index = name.lastIndexOf(Constants.mcp_delimiter);
  if (index <= 0) {
    return { tool: name };
  }
  return { tool: name.slice(0, index), server: name.slice(index + Constants.mcp_delimiter.length) };
}

/** Argument names only: values can carry mail bodies, tokens or personal data. */
function argumentKeys(input: unknown): string | null {
  if (input == null || typeof input !== 'object' || Array.isArray(input)) {
    return null;
  }
  const keys = Object.keys(input).slice(0, MAX_KEYS).join(',');
  return keys.slice(0, MAX_KEYS_LENGTH);
}

function toolTarget(name: unknown): RecordAuditEntryInput['target'] {
  const id = typeof name === 'string' && name.length > 0 ? name.slice(0, 256) : 'unknown';
  return { type: 'tool', id, name: id };
}

/** Writes without waiting: a tool call must never stall on the audit store. */
function dispatch(record: RecordAuditEntry, input: RecordAuditEntryInput): void {
  const fail = (err: unknown) =>
    logger.error(`[Tool audit] write failed for ${input.action}`, getSafeErrorMetadata(err));
  try {
    Promise.resolve(record(input)).catch(fail);
  } catch (err) {
    fail(err);
  }
}

type CallInput = BaseHookInput &
  Pick<PermissionDeniedHookInput, 'toolName' | 'toolInput' | 'toolUseId'>;

function callMetadata(input: CallInput, conversationId?: string): AuditMetadata {
  const { server } = splitToolName(input.toolName);
  return {
    toolUseId: input.toolUseId,
    runId: input.runId,
    agentId: input.agentId ?? null,
    executingAgentId: input.executingAgentId ?? null,
    conversationId: conversationId ?? input.threadId ?? null,
    mcpServer: server ?? null,
    argumentKeys: argumentKeys(input.toolInput),
  };
}

export interface ToolAuditHooks {
  /** Records each call of a finished batch as executed or failed. */
  batch: HookCallback<'PostToolBatch'>;
  /** Records a call that policy, a hook or a person refused before it ran. */
  denied: HookCallback<'PermissionDenied'>;
}

/**
 * Hooks that record each tool call of one run in the audit log. They observe only: every hook
 * returns an empty output, so they never change a decision, the arguments or the result.
 * `PostToolBatch` and `PermissionDenied` are not result-altering events, so registering them
 * keeps eager tool execution on. The error text of a failed call and the reason of a denial
 * are left out, since both can echo arguments or tool output.
 */
export function createToolAuditHooks(options: {
  record: RecordAuditEntry;
  person: AuditPerson;
  conversationId?: string;
}): ToolAuditHooks {
  const { record, person, conversationId } = options;
  const actor = { type: 'user' as const, id: person.id, name: person.name };
  /** A refused call can also come back in its batch as an error; it is recorded once. */
  const refused = new Set<string>();
  const write = (
    action: 'tool_call.executed' | 'tool_call.failed' | 'tool_call.denied',
    outcome: 'success' | 'failure' | 'denied',
    input: CallInput,
  ) => {
    try {
      dispatch(record, {
        action,
        outcome,
        actor,
        target: toolTarget(input.toolName),
        metadata: callMetadata(input, conversationId),
        tenantId: person.tenantId,
      });
    } catch (err) {
      logger.error(`[Tool audit] ${action} not recorded`, getSafeErrorMetadata(err));
    }
  };
  return {
    batch: (input) => {
      for (const entry of input.entries) {
        if (refused.delete(entry.toolUseId)) {
          continue;
        }
        const call: CallInput = { ...input, ...entry };
        if (entry.status === 'error') {
          write('tool_call.failed', 'failure', call);
        } else {
          write('tool_call.executed', 'success', call);
        }
      }
      return {};
    },
    denied: (input) => {
      if (input.toolUseId) {
        refused.add(input.toolUseId);
      }
      write('tool_call.denied', 'denied', input);
      return {};
    },
  };
}

/**
 * Records a person's decisions on one paused batch of tool calls. Edited arguments, typed
 * responses and rejection reasons are left out; the entry names the tool and the decision.
 */
export function recordApprovalDecisions(options: {
  record: RecordAuditEntry;
  person: AuditPerson;
  payload: Agents.ToolApprovalInterruptPayload;
  resolutions: readonly Agents.ToolApprovalResolution[];
  conversationId?: string;
  agentId?: string;
}): void {
  const { record, person, payload, resolutions, conversationId, agentId } = options;
  const requests = new Map(payload.action_requests.map((item) => [item.tool_call_id, item]));
  for (const resolution of resolutions) {
    const request = requests.get(resolution.tool_call_id);
    if (!request) {
      continue;
    }
    const { server } = splitToolName(request.name);
    const rejected = resolution.decision === 'reject';
    dispatch(record, {
      action: 'approval.decided',
      outcome: rejected ? 'denied' : 'success',
      severity: 'info',
      actor: { type: 'user', id: person.id, name: person.name },
      target: toolTarget(request.name),
      metadata: {
        decision: String(resolution.decision).slice(0, 32),
        scope: resolution.scope != null ? String(resolution.scope).slice(0, 32) : null,
        toolUseId: resolution.tool_call_id,
        agentId: agentId ?? null,
        conversationId: conversationId ?? null,
        mcpServer: server ?? null,
      },
      tenantId: person.tenantId,
    });
  }
}

/**
 * Entry point for the resume route: records the decisions of a consumed approval batch when
 * `audit.toolCalls` is on, and does nothing otherwise or for other pending actions.
 */
export function auditApprovalResume(options: {
  record?: RecordAuditEntry;
  config?: { audit?: { toolCalls?: boolean } } | null;
  user?: { id?: string; name?: string; username?: string; email?: string; tenantId?: string };
  payload?: Agents.ToolApprovalInterruptPayload | { type: string };
  decisions?: unknown;
  conversationId?: string;
  agentId?: string;
}): void {
  const { record, config, user, payload, decisions, conversationId, agentId } = options;
  if (!record || !user || payload?.type !== 'tool_approval' || !isToolAuditEnabled(config)) {
    return;
  }
  const person = toAuditPerson(user);
  const requests = (payload as Agents.ToolApprovalInterruptPayload).action_requests;
  if (!person || !Array.isArray(decisions) || !Array.isArray(requests)) {
    return;
  }
  /** Auditing observes the resume; a malformed payload must never fail it. */
  try {
    recordApprovalDecisions({
      record,
      person,
      payload: payload as Agents.ToolApprovalInterruptPayload,
      resolutions: decisions as Agents.ToolApprovalResolution[],
      conversationId,
      agentId,
    });
  } catch (err) {
    logger.error('[Tool audit] approval decisions not recorded', getSafeErrorMetadata(err));
  }
}

/**
 * Builds the Responses API hook that records a saved approval decision. The decision belongs
 * to the response's owner; their profile and config are read once per decision, off the
 * request path, and any failure is logged without affecting the response.
 */
export function createResponseDecisionAudit(options: {
  record?: RecordAuditEntry;
  findUser: (userId: string) => Promise<IUser | null>;
  getConfig: (user: IUser) => Promise<AppConfig>;
}):
  | ((input: {
      record: { userId: string; tenantId?: string; conversationId?: string; agentId?: string };
      action: { payload?: Agents.ToolApprovalInterruptPayload | { type: string } };
      decision: { decisions?: unknown };
    }) => void)
  | undefined {
  const { record, findUser, getConfig } = options;
  if (!record) {
    return undefined;
  }
  return ({ record: response, action, decision }) => {
    if (action.payload?.type !== 'tool_approval') {
      return;
    }
    void (async () => {
      const user = await findUser(response.userId);
      if (!user) {
        return;
      }
      const appConfig = await getConfig(user);
      auditApprovalResume({
        record,
        config: appConfig?.config,
        user: {
          id: String(user._id ?? response.userId),
          name: user.name,
          username: user.username,
          email: user.email,
          tenantId: response.tenantId ?? user.tenantId,
        },
        payload: action.payload,
        decisions: decision.decisions,
        conversationId: response.conversationId,
        agentId: response.agentId,
      });
    })().catch((err) =>
      logger.error('[Tool audit] response decision not recorded', getSafeErrorMetadata(err)),
    );
  };
}
