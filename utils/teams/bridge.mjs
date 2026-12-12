/**
 * IMP-Chat Teams bridge: receives Microsoft Teams messages from the Bot Framework, checks
 * who sent them and answers with an IMP-Chat agent through its OpenAI-compatible API.
 *
 * No third-party packages: JWT checks use node:crypto, HTTP uses fetch. Every dependency
 * (config, fetch, clock, logger) is passed in, so the module is tested without a network.
 */
import crypto from 'node:crypto';

export const ISSUER = 'https://api.botframework.com';
export const OPENID_URL = 'https://login.botframework.com/v1/.well-known/openidconfiguration';
const SKEW = 300;
const KEY_TTL = 12 * 60 * 60 * 1000;
const KEY_RETRY = 5 * 60 * 1000;
const MAX_INPUT = 4000;
const MAX_REPLY = 20000;

/**
 * Reads the bridge settings from environment variables.
 * @returns {{ ok: true, value: object } | { ok: false, error: { code: string, message: string } }}
 */
export function readConfig(env) {
  const required = [
    'MICROSOFT_APP_ID',
    'MICROSOFT_APP_PASSWORD',
    'MICROSOFT_APP_TENANT_ID',
    'IMPCHAT_API_KEY',
    'IMPCHAT_AGENT_ID',
  ];
  const missing = required.filter((name) => !env[name]?.trim());
  if (missing.length) {
    return { ok: false, error: { code: 'missing_env', message: `Missing: ${missing.join(', ')}` } };
  }
  const list = (value) =>
    (value ?? '')
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
  const url = (env.IMPCHAT_URL || 'http://api:3080').replace(/\/+$/, '');
  if (!/^https?:\/\//.test(url)) {
    return { ok: false, error: { code: 'bad_url', message: 'IMPCHAT_URL must be http(s)' } };
  }
  const historyLimit = Number.parseInt(env.TEAMS_HISTORY ?? '20', 10);
  const timeout = Number.parseInt(env.TEAMS_TIMEOUT ?? '120', 10);
  return {
    ok: true,
    value: {
      appId: env.MICROSOFT_APP_ID.trim(),
      password: env.MICROSOFT_APP_PASSWORD,
      tenantId: env.MICROSOFT_APP_TENANT_ID.trim().toLowerCase(),
      apiKey: env.IMPCHAT_API_KEY,
      agentId: env.IMPCHAT_AGENT_ID.trim(),
      url,
      users: list(env.TEAMS_ALLOWED_USERS),
      hosts: list(env.TEAMS_SERVICE_HOSTS || 'smba.trafficmanager.net'),
      historyLimit:
        Number.isFinite(historyLimit) && historyLimit > 0 ? Math.min(historyLimit, 100) : 20,
      timeout: (Number.isFinite(timeout) && timeout > 0 ? Math.min(timeout, 900) : 120) * 1000,
    },
  };
}

const SEGMENT = /^[A-Za-z0-9_-]+$/;

function decode(segment) {
  return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
}

/**
 * Verifies a Bot Framework bearer token against the given signing keys.
 * Returns `{ ok: false, error: { code } }` for every rejected token; never throws for bad input.
 */
export function verifyToken(token, { keys, appId, channelId, serviceUrl, now }) {
  const fail = (code) => ({ ok: false, error: { code } });
  if (typeof token !== 'string') return fail('missing_token');
  const parts = token.split('.');
  if (parts.length !== 3 || !parts.every((part) => SEGMENT.test(part))) return fail('malformed');
  let header;
  let claims;
  try {
    header = decode(parts[0]);
    claims = decode(parts[1]);
  } catch {
    return fail('malformed');
  }
  if (header?.alg !== 'RS256' || typeof header.kid !== 'string') return fail('bad_alg');
  const key = keys.find((item) => item?.kid === header.kid);
  if (!key) return fail('unknown_key');
  if (!Array.isArray(key.endorsements) || !key.endorsements.includes(channelId)) {
    return fail('not_endorsed');
  }
  let valid = false;
  try {
    const publicKey = crypto.createPublicKey({
      key: { kty: key.kty, n: key.n, e: key.e },
      format: 'jwk',
    });
    valid = crypto.verify(
      'RSA-SHA256',
      Buffer.from(`${parts[0]}.${parts[1]}`),
      publicKey,
      Buffer.from(parts[2], 'base64url'),
    );
  } catch {
    return fail('bad_key');
  }
  if (!valid) return fail('bad_signature');
  if (claims?.iss !== ISSUER) return fail('bad_issuer');
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audience.includes(appId)) return fail('bad_audience');
  if (typeof claims.exp !== 'number' || claims.exp + SKEW < now) return fail('expired');
  if (typeof claims.nbf === 'number' && claims.nbf - SKEW > now) return fail('not_yet_valid');
  if (claims.serviceurl !== serviceUrl) return fail('bad_service_url');
  return { ok: true, value: claims };
}

/** True when the activity's serviceUrl is HTTPS on one of the allowed Teams hosts. */
export function isAllowedServiceUrl(value, hosts) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) {
    return false;
  }
  return hosts.includes(parsed.hostname.toLowerCase());
}

/** Removes `<at>…</at>` mentions and surrounding whitespace from a Teams message. */
export function cleanText(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/<at>[^<]*<\/at>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Bounded per-conversation history (oldest conversations are dropped first). */
export function createHistory({ limit, conversations = 500 }) {
  const store = new Map();
  return {
    get(id) {
      return store.get(id) ?? [];
    },
    push(id, ...messages) {
      const list = [...(store.get(id) ?? []), ...messages].slice(-limit);
      store.delete(id);
      store.set(id, list);
      while (store.size > conversations) store.delete(store.keys().next().value);
    },
    clear(id) {
      store.delete(id);
    },
    get size() {
      return store.size;
    },
  };
}

/** Caches the Bot Framework signing keys; refreshes on an unknown key at most every 5 minutes. */
export function createKeySource({ fetch, now }) {
  let keys = [];
  let loadedAt = 0;
  let pending = null;
  async function load() {
    const meta = await fetch(OPENID_URL, { signal: AbortSignal.timeout(10_000) });
    if (!meta.ok) throw new Error(`openid metadata ${meta.status}`);
    const { jwks_uri: uri } = await meta.json();
    if (typeof uri !== 'string' || !uri.startsWith('https://login.botframework.com/')) {
      throw new Error('unexpected jwks_uri');
    }
    const res = await fetch(uri, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`jwks ${res.status}`);
    const body = await res.json();
    keys = Array.isArray(body?.keys) ? body.keys : [];
    loadedAt = now();
  }
  async function refresh() {
    pending ??= load().finally(() => {
      pending = null;
    });
    await pending;
  }
  return {
    async keys({ force = false } = {}) {
      const age = now() - loadedAt;
      if (!loadedAt || age > KEY_TTL || (force && age > KEY_RETRY)) await refresh();
      return keys;
    },
  };
}

/** Fetches and caches the bot's outgoing token for the Bot Connector API. */
export function createTokenSource({ config, fetch, now }) {
  let token = null;
  let expires = 0;
  return async function getToken() {
    if (token && now() < expires - 60_000) return token;
    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: config.appId,
      client_secret: config.password,
      scope: 'https://api.botframework.com/.default',
    });
    const res = await fetch(
      `https://login.microsoftonline.com/${encodeURIComponent(config.tenantId)}/oauth2/v2.0/token`,
      { method: 'POST', body, signal: AbortSignal.timeout(15_000) },
    );
    if (!res.ok) throw new Error(`token ${res.status}`);
    const data = await res.json();
    if (typeof data?.access_token !== 'string') throw new Error('token missing');
    token = data.access_token;
    expires = now() + (Number(data.expires_in) || 300) * 1000;
    return token;
  };
}

const TEXT = {
  denied: (id) =>
    `Du bist für IMP-Chat in Teams nicht freigeschaltet. Bitte gib der Administration diese ID: ${id}`,
  personal: 'Ich antworte nur im persönlichen Chat. Schreib mir bitte direkt.',
  busy: 'Einen Moment, ich arbeite noch an deiner letzten Nachricht.',
  reset: 'Verlauf gelöscht. Wir fangen neu an.',
  resetBusy: 'Verlauf gelöscht. Die Antwort, an der ich gerade arbeite, verwerfe ich.',
  tooLong: `Die Nachricht ist zu lang (höchstens ${MAX_INPUT} Zeichen).`,
  failed: 'Das hat leider nicht geklappt. Bitte versuch es später noch einmal.',
  empty: 'Ich habe darauf keine Antwort erhalten.',
};

/**
 * Creates the request handler.
 * `handle({ authorization, activity })` answers synchronously with an HTTP status and runs
 * the agent in the background (Teams expects an answer within 15 seconds).
 */
export function createBridge({ config, fetch, now = Date.now, log = console }) {
  const keySource = createKeySource({ fetch, now });
  const getToken = createTokenSource({ config, fetch, now });
  const history = createHistory({ limit: config.historyLimit });
  const busy = new Set();
  /** Bumped by every reset, so a run started before it can neither answer nor refill history. */
  const generations = new Map();
  const tasks = new Set();

  async function send(activity, payload) {
    const base = activity.serviceUrl.endsWith('/')
      ? activity.serviceUrl
      : `${activity.serviceUrl}/`;
    const conversation = encodeURIComponent(activity.conversation.id);
    const path =
      payload.type === 'message' && typeof activity.id === 'string'
        ? `v3/conversations/${conversation}/activities/${encodeURIComponent(activity.id)}`
        : `v3/conversations/${conversation}/activities`;
    const res = await fetch(new URL(path, base), {
      method: 'POST',
      headers: {
        authorization: `Bearer ${await getToken()}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ ...payload, replyToId: activity.id }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`reply ${res.status}`);
  }

  const reply = (activity, text) =>
    send(activity, { type: 'message', textFormat: 'markdown', text: text.slice(0, MAX_REPLY) });

  async function ask(messages) {
    const res = await fetch(`${config.url}/api/agents/v1/chat/completions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${config.apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ model: config.agentId, messages, stream: false }),
      signal: AbortSignal.timeout(config.timeout),
    });
    if (!res.ok) throw new Error(`impchat ${res.status}`);
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    return typeof content === 'string' ? content.trim() : '';
  }

  async function converse(activity, user, text) {
    const id = `${activity.conversation.id}|${user}`;
    if (/^\/?(neu|new|reset)$/i.test(text)) {
      history.clear(id);
      if (!busy.has(id)) return reply(activity, TEXT.reset);
      generations.set(id, (generations.get(id) ?? 0) + 1);
      return reply(activity, TEXT.resetBusy);
    }
    if (busy.has(id)) return reply(activity, TEXT.busy);
    busy.add(id);
    const generation = generations.get(id) ?? 0;
    const stale = () => (generations.get(id) ?? 0) !== generation;
    try {
      await send(activity, { type: 'typing' }).catch(() => {});
      const question = { role: 'user', content: text };
      const answer = await ask([...history.get(id), question]);
      if (stale()) return;
      if (!answer) return reply(activity, TEXT.empty);
      history.push(id, question, { role: 'assistant', content: answer });
      return reply(activity, answer);
    } catch (error) {
      log.error(`[teams] run failed: ${error?.message ?? 'unknown'}`);
      if (stale()) return;
      return reply(activity, TEXT.failed);
    } finally {
      busy.delete(id);
      generations.delete(id);
    }
  }

  function background(promise) {
    const task = promise
      .catch((error) => log.error(`[teams] reply failed: ${error?.message ?? 'unknown'}`))
      .finally(() => tasks.delete(task));
    tasks.add(task);
  }

  async function authenticate(authorization, activity) {
    const match = /^Bearer ([^\s]+)$/.exec(authorization ?? '');
    if (!match) return { ok: false, error: { code: 'missing_token' } };
    const input = {
      appId: config.appId,
      channelId: activity.channelId,
      serviceUrl: activity.serviceUrl,
      now: Math.floor(now() / 1000),
    };
    let result = verifyToken(match[1], { ...input, keys: await keySource.keys() });
    if (!result.ok && result.error.code === 'unknown_key') {
      result = verifyToken(match[1], { ...input, keys: await keySource.keys({ force: true }) });
    }
    return result;
  }

  return {
    history,
    /** Resolves when every background reply has finished (tests, shutdown). */
    settle: () => Promise.allSettled([...tasks]),
    async handle({ authorization, activity }) {
      if (
        activity == null ||
        typeof activity !== 'object' ||
        typeof activity.serviceUrl !== 'string' ||
        typeof activity.channelId !== 'string' ||
        typeof activity.conversation?.id !== 'string'
      ) {
        return { status: 400 };
      }
      if (activity.channelId !== 'msteams') return { status: 403 };
      if (!isAllowedServiceUrl(activity.serviceUrl, config.hosts)) return { status: 403 };
      let auth;
      try {
        auth = await authenticate(authorization, activity);
      } catch (error) {
        log.error(`[teams] signing keys unavailable: ${error?.message ?? 'unknown'}`);
        return { status: 503 };
      }
      if (!auth.ok) {
        log.warn(`[teams] rejected token: ${auth.error.code}`);
        return { status: 401 };
      }
      const tenant = String(
        activity.channelData?.tenant?.id ?? activity.conversation?.tenantId ?? '',
      ).toLowerCase();
      if (tenant !== config.tenantId) return { status: 403 };
      if (activity.type !== 'message') return { status: 200 };

      const user = String(activity.from?.aadObjectId ?? '').toLowerCase();
      if (!user || !(config.users.includes('*') || config.users.includes(user))) {
        background(reply(activity, TEXT.denied(user || 'unbekannt')));
        return { status: 200 };
      }
      if (activity.conversation.conversationType !== 'personal') {
        background(reply(activity, TEXT.personal));
        return { status: 200 };
      }
      const text = cleanText(activity.text);
      if (!text) return { status: 200 };
      if (text.length > MAX_INPUT) {
        background(reply(activity, TEXT.tooLong));
        return { status: 200 };
      }
      background(converse(activity, user, text));
      return { status: 200 };
    },
  };
}
