/**
 * HTTP entry point of the IMP-Chat Teams bridge.
 * POST /api/messages  Bot Framework messaging endpoint
 * GET  /healthz       liveness
 */
import http from 'node:http';
import { createBridge, readConfig } from './bridge.mjs';

const MAX_BODY = 256 * 1024;

const config = readConfig(process.env);
if (!config.ok) {
  console.error(`[teams] ${config.error.message}`);
  process.exit(1);
}
if (config.value.users.length === 0) {
  console.warn('[teams] TEAMS_ALLOWED_USERS is empty: every sender is refused.');
}

const bridge = createBridge({ config: config.value, fetch: globalThis.fetch });

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const end = (status) => {
    res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
    res.end();
  };
  const { pathname } = new URL(req.url ?? '/', 'http://localhost');
  if (req.method === 'GET' && pathname === '/healthz') return end(200);
  if (pathname !== '/api/messages') return end(404);
  if (req.method !== 'POST') return end(405);
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return end(415);
  let activity;
  try {
    activity = JSON.parse(await readBody(req));
  } catch (error) {
    return end(error?.status ?? 400);
  }
  try {
    const { status } = await bridge.handle({ authorization: req.headers.authorization, activity });
    return end(status);
  } catch (error) {
    console.error(`[teams] request failed: ${error?.message ?? 'unknown'}`);
    return end(500);
  }
});

server.requestTimeout = 30_000;
server.headersTimeout = 15_000;
const port = Number.parseInt(process.env.PORT ?? '3978', 10);
server.listen(port, '0.0.0.0', () => console.log(`[teams] listening on ${port}`));

const stop = () => {
  server.close();
  bridge.settle().finally(() => process.exit(0));
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
