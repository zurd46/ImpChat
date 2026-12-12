import type { PostToolBatchHookInput, PermissionDeniedHookInput } from '@librechat/agents';
import type { IUser, AppConfig, RecordAuditEntryInput } from '@librechat/data-schemas';
import type { Agents } from 'librechat-data-provider';
import {
  splitToolName,
  toAuditPerson,
  isToolAuditEnabled,
  auditApprovalResume,
  createToolAuditHooks,
  createResponseDecisionAudit,
} from './audit';

const person = { id: 'u1', name: 'Dana', tenantId: 't1' };
const signal = new AbortController().signal;

function recorder() {
  const entries: RecordAuditEntryInput[] = [];
  const record = jest.fn(async (input: RecordAuditEntryInput) => {
    entries.push(input);
    return null;
  });
  return { entries, record };
}

function batch(entries: PostToolBatchHookInput['entries']): PostToolBatchHookInput {
  return { hook_event_name: 'PostToolBatch', runId: 'r1', agentId: 'a1', threadId: 'c1', entries };
}

describe('splitToolName', () => {
  it('separates an MCP tool from its server', () => {
    expect(splitToolName('send-mail_mcp_microsoft365')).toEqual({
      tool: 'send-mail',
      server: 'microsoft365',
    });
  });

  it('keeps a plain tool name whole', () => {
    expect(splitToolName('web_search')).toEqual({ tool: 'web_search' });
  });
});

describe('isToolAuditEnabled', () => {
  it('is off unless audit.toolCalls is true', () => {
    expect(isToolAuditEnabled(undefined)).toBe(false);
    expect(isToolAuditEnabled({ audit: { toolCalls: false } })).toBe(false);
    expect(isToolAuditEnabled({ audit: { toolCalls: true } })).toBe(true);
  });
});

describe('toAuditPerson', () => {
  it('prefers the display name and falls back to username, email and id', () => {
    expect(toAuditPerson({ id: 'u1', name: 'Dana' })?.name).toBe('Dana');
    expect(toAuditPerson({ id: 'u1', username: 'dana' })?.name).toBe('dana');
    expect(toAuditPerson({ id: 'u1' })?.name).toBe('u1');
    expect(toAuditPerson({})).toBeNull();
  });
});

describe('createToolAuditHooks', () => {
  it('records executed and failed calls without arguments, output or error text', async () => {
    const { entries, record } = recorder();
    const hooks = createToolAuditHooks({ record, person, conversationId: 'c1' });

    const output = await hooks.batch(
      batch([
        {
          toolName: 'send-mail_mcp_microsoft365',
          toolInput: { to: 'x@example.com', body: 'secret body' },
          toolUseId: 'call-1',
          status: 'success',
          toolOutput: 'sent with token abc',
        },
        {
          toolName: 'web_search',
          toolInput: { query: 'private query' },
          toolUseId: 'call-2',
          status: 'error',
          error: 'failed for private query',
        },
      ]),
      signal,
    );

    expect(output).toEqual({});
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      action: 'tool_call.executed',
      outcome: 'success',
      actor: { type: 'user', id: 'u1', name: 'Dana' },
      target: { type: 'tool', id: 'send-mail_mcp_microsoft365' },
      tenantId: 't1',
      metadata: {
        toolUseId: 'call-1',
        runId: 'r1',
        agentId: 'a1',
        conversationId: 'c1',
        mcpServer: 'microsoft365',
        argumentKeys: 'to,body',
      },
    });
    expect(entries[1]).toMatchObject({ action: 'tool_call.failed', outcome: 'failure' });
    const serialized = JSON.stringify(entries);
    expect(serialized).not.toContain('secret body');
    expect(serialized).not.toContain('x@example.com');
    expect(serialized).not.toContain('token abc');
    expect(serialized).not.toContain('private query');
  });

  it('records a refused call once, even when its batch reports it as an error', async () => {
    const { entries, record } = recorder();
    const hooks = createToolAuditHooks({ record, person });
    const denied: PermissionDeniedHookInput = {
      hook_event_name: 'PermissionDenied',
      runId: 'r1',
      toolName: 'delete-mail_mcp_microsoft365',
      toolInput: { id: 'm1' },
      toolUseId: 'call-3',
      reason: 'contains user text',
    };

    await hooks.denied(denied, signal);
    await hooks.batch(
      batch([
        {
          toolName: 'delete-mail_mcp_microsoft365',
          toolInput: { id: 'm1' },
          toolUseId: 'call-3',
          status: 'error',
          error: 'Blocked by hook',
        },
      ]),
      signal,
    );

    expect(entries.map((entry) => entry.action)).toEqual(['tool_call.denied']);
    expect(entries[0].outcome).toBe('denied');
    expect(JSON.stringify(entries)).not.toContain('contains user text');
  });

  it('keeps the tool call going when the audit store fails', async () => {
    const record = jest.fn(async () => {
      throw new Error('store down');
    });
    const hooks = createToolAuditHooks({ record, person });

    const output = await hooks.batch(
      batch([{ toolName: 'time', toolInput: {}, toolUseId: 'call-4', status: 'success' }]),
      signal,
    );
    await new Promise((resolve) => setImmediate(resolve));

    expect(output).toEqual({});
    expect(record).toHaveBeenCalledTimes(1);
  });
});

describe('auditApprovalResume', () => {
  const payload: Agents.ToolApprovalInterruptPayload = {
    type: 'tool_approval',
    action_requests: [
      { name: 'send-mail_mcp_microsoft365', arguments: { body: 'hi' }, tool_call_id: 'call-1' },
      { name: 'delete-mail_mcp_microsoft365', arguments: { id: 'm1' }, tool_call_id: 'call-2' },
    ],
    review_configs: [],
  };

  it('records each decision without edited arguments, responses or reasons', () => {
    const { entries, record } = recorder();
    auditApprovalResume({
      record,
      config: { audit: { toolCalls: true } },
      user: { id: 'u1', name: 'Dana' },
      payload,
      decisions: [
        { tool_call_id: 'call-1', decision: 'edit', editedArguments: { body: 'edited text' } },
        { tool_call_id: 'call-2', decision: 'reject', reason: 'my private reason' },
        { tool_call_id: 'unknown', decision: 'approve' },
      ],
      conversationId: 'c1',
      agentId: 'a1',
    });

    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      action: 'approval.decided',
      outcome: 'success',
      target: { id: 'send-mail_mcp_microsoft365' },
      metadata: { decision: 'edit', toolUseId: 'call-1', agentId: 'a1', conversationId: 'c1' },
    });
    expect(entries[1]).toMatchObject({ outcome: 'denied', metadata: { decision: 'reject' } });
    const serialized = JSON.stringify(entries);
    expect(serialized).not.toContain('edited text');
    expect(serialized).not.toContain('my private reason');
  });

  it('records a request without a tool name as unknown instead of throwing', () => {
    const { entries, record } = recorder();
    const nameless = {
      type: 'tool_approval',
      action_requests: [{ arguments: {}, tool_call_id: 'call-9' }],
      review_configs: [],
    } as unknown as Agents.ToolApprovalInterruptPayload;

    expect(() =>
      auditApprovalResume({
        record,
        config: { audit: { toolCalls: true } },
        user: { id: 'u1' },
        payload: nameless,
        decisions: [{ tool_call_id: 'call-9', decision: 'approve' }],
      }),
    ).not.toThrow();
    expect(entries[0]).toMatchObject({ target: { type: 'tool', id: 'unknown' } });
  });

  it('does nothing when tool auditing is off or the action is not an approval', () => {
    const { record } = recorder();
    const decisions = [{ tool_call_id: 'call-1', decision: 'approve' }];
    auditApprovalResume({ record, config: {}, user: { id: 'u1' }, payload, decisions });
    auditApprovalResume({
      record,
      config: { audit: { toolCalls: true } },
      user: { id: 'u1' },
      payload: { type: 'ask_user_question' },
      decisions,
    });
    expect(record).not.toHaveBeenCalled();
  });
});

describe('createResponseDecisionAudit', () => {
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  const user = { _id: 'u9', name: 'Dana', email: 'dana@example.com' } as unknown as IUser;
  const response = { userId: 'u9', tenantId: 't9', conversationId: 'c9', agentId: 'agent_9' };
  const action = {
    payload: {
      type: 'tool_approval',
      action_requests: [
        { name: 'send-mail_mcp_microsoft365', tool_call_id: 'x', arguments: { to: 'a' } },
      ],
      review_configs: [],
    } as Agents.ToolApprovalInterruptPayload,
  };
  const enabled = { config: { audit: { toolCalls: true } } } as unknown as AppConfig;

  it("records the response owner's decision with their own config", async () => {
    const { entries, record } = recorder();
    const getConfig = jest.fn(async () => enabled);
    const onDecided = createResponseDecisionAudit({
      record,
      findUser: async () => user,
      getConfig,
    });
    onDecided?.({
      record: response,
      action,
      decision: { decisions: [{ tool_call_id: 'x', decision: 'reject' }] },
    });
    await flush();
    expect(getConfig).toHaveBeenCalledWith(user);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      action: 'approval.decided',
      outcome: 'denied',
      actor: { type: 'user', id: 'u9', name: 'Dana' },
      target: { type: 'tool', id: 'send-mail_mcp_microsoft365' },
      tenantId: 't9',
      metadata: { conversationId: 'c9', agentId: 'agent_9', mcpServer: 'microsoft365' },
    });
    expect(JSON.stringify(entries)).not.toContain('"to"');
  });

  it('records nothing when auditing is off, the user is gone or the action is a question', async () => {
    const { entries, record } = recorder();
    const decision = { decisions: [{ tool_call_id: 'x', decision: 'approve' }] };
    createResponseDecisionAudit({
      record,
      findUser: async () => user,
      getConfig: async () => ({}) as AppConfig,
    })?.({ record: response, action, decision });
    createResponseDecisionAudit({
      record,
      findUser: async () => null,
      getConfig: async () => enabled,
    })?.({ record: response, action, decision });
    createResponseDecisionAudit({
      record,
      findUser: async () => user,
      getConfig: async () => enabled,
    })?.({ record: response, action: { payload: { type: 'ask_user_question' } }, decision });
    await flush();
    expect(entries).toHaveLength(0);
    expect(
      createResponseDecisionAudit({ findUser: async () => user, getConfig: async () => enabled }),
    ).toBeUndefined();
  });

  it('never throws when the user lookup fails', async () => {
    const { record } = recorder();
    const onDecided = createResponseDecisionAudit({
      record,
      findUser: async () => {
        throw new Error('db down');
      },
      getConfig: async () => enabled,
    });
    expect(() =>
      onDecided?.({ record: response, action, decision: { decisions: [] } }),
    ).not.toThrow();
    await flush();
    expect(record).not.toHaveBeenCalled();
  });
});
