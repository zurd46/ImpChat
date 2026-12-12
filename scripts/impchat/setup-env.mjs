#!/usr/bin/env node
/**
 * Creates .env for IMP-Chat: LibreChat's .env.example + the IMP-Chat values from
 * .env.impchat.example, with every required secret generated locally.
 * Usage: node scripts/impchat/setup-env.mjs [--force]
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const target = path.join(root, '.env');
const force = process.argv.includes('--force');

if (fs.existsSync(target) && !force) {
  console.error('.env already exists. Re-run with --force to overwrite it (your current secrets would be replaced).');
  process.exit(1);
}

const hex = (bytes) => crypto.randomBytes(bytes).toString('hex');
const generated = {
  CREDS_KEY: hex(32),
  CREDS_IV: hex(16),
  JWT_SECRET: hex(32),
  JWT_REFRESH_SECRET: hex(32),
  MEILI_MASTER_KEY: hex(32),
  SEARXNG_SECRET: hex(32),
  SPEECH_API_KEY: hex(32),
  CHANNEL_SERVICE_TOKEN: hex(32),
  VNC_PASSWORD: hex(4),
  ADMIN_PANEL_SESSION_SECRET: hex(32),
  OPENID_SESSION_SECRET: hex(32),
};

/** Parses KEY=VALUE lines (comments and blanks ignored). */
function parse(text) {
  const out = new Map();
  for (const line of text.split(/\r?\n/)) {
    const m = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
    if (m) out.set(m[1], m[2]);
  }
  return out;
}

const base = fs.readFileSync(path.join(root, '.env.example'), 'utf8');
const overlay = parse(fs.readFileSync(path.join(root, '.env.impchat.example'), 'utf8'));
for (const [key, value] of Object.entries(generated)) {
  if (!overlay.get(key)) overlay.set(key, value);
}

const seen = new Set();
const lines = base.split(/\r?\n/).map((line) => {
  const m = /^#?\s?([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
  if (!m || !overlay.has(m[1]) || seen.has(m[1])) return line;
  // Replace the first (commented or active) occurrence in LibreChat's template.
  if (line.startsWith('#') && !/^#\s?[A-Z][A-Z0-9_]*=/.test(line)) return line;
  seen.add(m[1]);
  return `${m[1]}=${overlay.get(m[1])}`;
});

const missing = [...overlay.keys()].filter((k) => !seen.has(k));
let result = lines.join('\n');
if (missing.length) {
  result += '\n\n#==================================================#\n#                    IMP-Chat                      #\n#==================================================#\n';
  result += missing.map((k) => `${k}=${overlay.get(k)}`).join('\n') + '\n';
}

if (process.platform !== 'win32') {
  result += `\n# Run containers as your own user (Linux file permissions).\nUID=${process.getuid()}\nGID=${process.getgid()}\n`;
}

fs.writeFileSync(target, result, { mode: 0o600 });
console.log('Created .env with freshly generated secrets.');
console.log('Next: add your model API keys to .env (or leave "user_provided"), then run: npm run impchat:up');
