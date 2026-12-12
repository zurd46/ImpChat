import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ISSUER,
  OPENID_URL,
  cleanText,
  readConfig,
  verifyToken,
  createBridge,
  createHistory,
  isAllowedServiceUrl,
} from './bridge.mjs';

const APP = '11111111-1111-1111-1111-111111111111';
const TENANT = '22222222-2222-2222-2222-222222222222';
const USER = '33333333-3333-3333-3333-333333333333';
const SERVICE = 'https://smba.trafficmanager.net/emea/';
const NOW = 1_800_000_000;

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', endorsements: ['msteams'] };

function sign(claims = {}, header = {}, key = privateKey) {
  const head = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'k1', ...header })).toString(
    'base64url',
  );
  const body = Buffer.from(
    JSON.stringify({ iss: ISSUER, aud: APP, exp: NOW + 600, serviceurl: SERVICE, ...claims }),
  ).toString('base64url');
  const sig = crypto.sign('RSA-SHA256', Buffer.from(`${head}.${body}`), key).toString('base64url');
  return `${head}.${body}.${sig}`;
}

const check = (token, extra = {}) =>
  verifyToken(token, {
    keys: [jwk],
    appId: APP,
    channelId: 'msteams',
    serviceUrl: SERVICE,
    now: NOW,
    ...extra,
  });

describe('verifyToken', () => {
  it('accepts a valid token', () => {
    assert.equal(check(sign()).ok, true);
  });

  const cases = [
    ['bad_issuer', sign({ iss: 'https://evil.example' })],
    ['bad_audience', sign({ aud: 'other' })],
    ['expired', sign({ exp: NOW - 301 })],
    ['not_yet_valid', sign({ nbf: NOW + 301 })],
    ['bad_service_url', sign({ serviceurl: 'https://smba.trafficmanager.net/amer/' })],
    ['unknown_key', sign({}, { kid: 'other' })],
    ['bad_alg', sign({}, { alg: 'none' })],
    [
      'bad_signature',
      sign({}, {}, crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey),
    ],
    ['malformed', 'a.b'],
    ['missing_token', undefined],
  ];
  for (const [code, token] of cases) {
    it(`rejects ${code}`, () => {
      assert.deepEqual(check(token), { ok: false, error: { code } });
    });
  }

  it('rejects a key not endorsed for the channel', () => {
    assert.deepEqual(check(sign(), { channelId: 'webchat' }), {
      ok: false,
      error: { code: 'not_endorsed' },
    });
  });

  it('rejects a token whose body was changed after signing', () => {
    const [head, , sig] = sign().split('.');
    const body = Buffer.from(
      JSON.stringify({ iss: ISSUER, aud: APP, exp: NOW + 9999, serviceurl: SERVICE }),
    ).toString('base64url');
    assert.equal(check(`${head}.${body}.${sig}`).error.code, 'bad_signature');
  });
});

describe('helpers', () => {
  it('allows only https Teams hosts', () => {
    const hosts = ['smba.trafficmanager.net'];
    assert.equal(isAllowedServiceUrl(SERVICE, hosts), true);
    assert.equal(isAllowedServiceUrl('http://smba.trafficmanager.net/', hosts), false);
    assert.equal(isAllowedServiceUrl('https://smba.trafficmanager.net.evil.io/', hosts), false);
    assert.equal(isAllowedServiceUrl('https://u:p@smba.trafficmanager.net/', hosts), false);
    assert.equal(isAllowedServiceUrl('https://smba.trafficmanager.net:8443/', hosts), false);
    assert.equal(isAllowedServiceUrl('not a url', hosts), false);
  });

  it('strips mentions', () => {
    assert.equal(cleanText('<at>IMP-Chat</at>  Hallo\n Welt '), 'Hallo Welt');
    assert.equal(cleanText(undefined), '');
  });

  it('bounds history per conversation and overall', () => {
    const history = createHistory({ limit: 3, conversations: 2 });
    history.push('a', 1, 2, 3, 4);
    assert.deepEqual(history.get('a'), [2, 3, 4]);
    history.push('b', 1);
    history.push('c', 1);
    assert.equal(history.size, 2);
    assert.deepEqual(history.get('a'), []);
  });

  it('requires the secrets and agent', () => {
    const result = readConfig({ MICROSOFT_APP_ID: APP });
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'missing_env');
    assert.doesNotMatch(result.error.message, /secret/i);
  });

  it('refuses everyone when no users are listed', () => {
    const result = readConfig(env());
    assert.deepEqual(result.value.users, []);
  });
});

function env(extra = {}) {
  return {
    MICROSOFT_APP_ID: APP,
    MICROSOFT_APP_PASSWORD: 'pw',
    MICROSOFT_APP_TENANT_ID: TENANT,
    IMPCHAT_API_KEY: 'key',
    IMPCHAT_AGENT_ID: 'agent_1',
    ...extra,
  };
}

function setup({ users = USER, answer = 'Antwort', impchatStatus = 200, hold } = {}) {
  const calls = [];
  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url === OPENID_URL)
      return json({ jwks_uri: 'https://login.botframework.com/v1/.well-known/keys' });
    if (url.endsWith('/.well-known/keys')) return json({ keys: [jwk] });
    if (url.startsWith('https://login.microsoftonline.com/'))
      return json({ access_token: 'bot', expires_in: 3600 });
    if (url.endsWith('/api/agents/v1/chat/completions')) {
      if (hold) await hold;
      return json({ choices: [{ message: { content: answer } }] }, impchatStatus);
    }
    if (url.startsWith(SERVICE)) return json({ id: 'r' });
    throw new Error(`unexpected ${url}`);
  };
  const config = readConfig(env({ TEAMS_ALLOWED_USERS: users })).value;
  const log = { error() {}, warn() {} };
  const bridge = createBridge({ config, fetch, now: () => NOW * 1000, log });
  return { bridge, calls };
}

function activity(extra = {}) {
  return {
    type: 'message',
    id: 'm1',
    channelId: 'msteams',
    serviceUrl: SERVICE,
    text: 'Hallo',
    from: { aadObjectId: USER },
    conversation: { id: 'c1', conversationType: 'personal', tenantId: TENANT },
    channelData: { tenant: { id: TENANT } },
    ...extra,
  };
}

const replies = (calls) =>
  calls
    .filter((call) => call.url.startsWith(SERVICE))
    .map((call) => JSON.parse(call.init.body))
    .filter((body) => body.type === 'message')
    .map((body) => body.text);

describe('bridge', () => {
  it('answers an allowed user with the agent and keeps history', async () => {
    const { bridge, calls } = setup();
    const auth = `Bearer ${sign()}`;
    assert.equal((await bridge.handle({ authorization: auth, activity: activity() })).status, 200);
    await bridge.settle();
    assert.deepEqual(replies(calls), ['Antwort']);
    const ask = calls.find((call) => call.url.endsWith('/chat/completions'));
    assert.equal(ask.init.headers.authorization, 'Bearer key');
    assert.deepEqual(JSON.parse(ask.init.body).messages, [{ role: 'user', content: 'Hallo' }]);
    assert.ok(calls.some((call) => call.url.endsWith('/v3/conversations/c1/activities/m1')));

    await bridge.handle({ authorization: auth, activity: activity({ id: 'm2', text: 'Weiter' }) });
    await bridge.settle();
    const second = calls.filter((call) => call.url.endsWith('/chat/completions'))[1];
    assert.equal(JSON.parse(second.init.body).messages.length, 3);
  });

  it('rejects requests without a valid token and calls nothing', async () => {
    const { bridge, calls } = setup();
    assert.equal(
      (await bridge.handle({ authorization: undefined, activity: activity() })).status,
      401,
    );
    assert.equal(
      (await bridge.handle({ authorization: `Bearer ${sign({ aud: 'x' })}`, activity: activity() }))
        .status,
      401,
    );
    assert.ok(!calls.some((call) => call.url.endsWith('/chat/completions')));
  });

  it('refuses a foreign service URL before fetching keys', async () => {
    const { bridge, calls } = setup();
    const result = await bridge.handle({
      authorization: `Bearer ${sign()}`,
      activity: activity({ serviceUrl: 'https://evil.example/' }),
    });
    assert.equal(result.status, 403);
    assert.equal(calls.length, 0);
  });

  it('refuses another tenant', async () => {
    const { bridge, calls } = setup();
    const other = { tenant: { id: '99999999-9999-9999-9999-999999999999' } };
    const result = await bridge.handle({
      authorization: `Bearer ${sign()}`,
      activity: activity({
        channelData: other,
        conversation: { id: 'c1', conversationType: 'personal' },
      }),
    });
    assert.equal(result.status, 403);
    assert.ok(!calls.some((call) => call.url.endsWith('/chat/completions')));
  });

  it('refuses users who are not listed (default deny)', async () => {
    const { bridge, calls } = setup({ users: '' });
    await bridge.handle({ authorization: `Bearer ${sign()}`, activity: activity() });
    await bridge.settle();
    assert.ok(!calls.some((call) => call.url.endsWith('/chat/completions')));
    assert.match(replies(calls)[0], new RegExp(USER));
  });

  it('answers only in personal chats', async () => {
    const { bridge, calls } = setup();
    await bridge.handle({
      authorization: `Bearer ${sign()}`,
      activity: activity({
        conversation: { id: 'c2', conversationType: 'channel', tenantId: TENANT },
      }),
    });
    await bridge.settle();
    assert.ok(!calls.some((call) => call.url.endsWith('/chat/completions')));
    assert.match(replies(calls)[0], /persönlichen Chat/);
  });

  it('hides IMP-Chat errors from the user', async () => {
    const { bridge, calls } = setup({ answer: 'secret detail', impchatStatus: 500 });
    await bridge.handle({ authorization: `Bearer ${sign()}`, activity: activity() });
    await bridge.settle();
    const [text] = replies(calls);
    assert.doesNotMatch(text, /secret|500/);
  });

  it('resets the history on /neu', async () => {
    const { bridge } = setup();
    const auth = `Bearer ${sign()}`;
    await bridge.handle({ authorization: auth, activity: activity() });
    await bridge.settle();
    assert.equal(bridge.history.size, 1);
    await bridge.handle({ authorization: auth, activity: activity({ text: '/neu' }) });
    await bridge.settle();
    assert.equal(bridge.history.get(`c1|${USER}`).length, 0);
  });

  it('discards a run that was in flight when the history was reset', async () => {
    let release;
    const hold = new Promise((resolve) => {
      release = resolve;
    });
    const { bridge, calls } = setup({ answer: 'alter Kontext', hold });
    const auth = `Bearer ${sign()}`;
    await bridge.handle({ authorization: auth, activity: activity() });
    await bridge.handle({ authorization: auth, activity: activity({ id: 'm2', text: '/neu' }) });
    release();
    await bridge.settle();
    assert.equal(bridge.history.get(`c1|${USER}`).length, 0);
    assert.deepEqual(replies(calls), [
      'Verlauf gelöscht. Die Antwort, an der ich gerade arbeite, verwerfe ich.',
    ]);

    await bridge.handle({ authorization: auth, activity: activity({ id: 'm3', text: 'Frisch' }) });
    await bridge.settle();
    const asks = calls.filter((call) => call.url.endsWith('/chat/completions'));
    assert.deepEqual(JSON.parse(asks.at(-1).init.body).messages, [
      { role: 'user', content: 'Frisch' },
    ]);
  });

  it('reads the agent timeout from TEAMS_TIMEOUT in seconds', () => {
    assert.equal(readConfig(env()).value.timeout, 120_000);
    assert.equal(readConfig(env({ TEAMS_TIMEOUT: '300' })).value.timeout, 300_000);
    assert.equal(readConfig(env({ TEAMS_TIMEOUT: 'x' })).value.timeout, 120_000);
    assert.equal(readConfig(env({ TEAMS_TIMEOUT: '99999' })).value.timeout, 900_000);
  });

  it('ignores non-message activities after authentication', async () => {
    const { bridge, calls } = setup();
    const result = await bridge.handle({
      authorization: `Bearer ${sign()}`,
      activity: activity({ type: 'conversationUpdate' }),
    });
    assert.equal(result.status, 200);
    assert.ok(!calls.some((call) => call.url.startsWith(SERVICE)));
  });
});
