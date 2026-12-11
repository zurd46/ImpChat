#!/usr/bin/env node
/**
 * One-time setup of the Microsoft 365, Google Workspace and GitHub connections.
 * Registers (Microsoft, with the Azure CLI) or guides through registering the OAuth app,
 * writes the client ID and secret to .env and switches on the matching containers.
 * Afterwards every user only clicks "Connect" in IMP-Chat.
 * Usage: npm run impchat:connect [-- microsoft|google|github ...]
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { execFile, spawn } from 'node:child_process';

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const envPath = path.join(root, '.env');

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SECRET = /^[A-Za-z0-9._~+/=-]{8,256}$/;
const PATTERNS = {
  msClient: GUID,
  msTenant: /^(common|organizations|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i,
  googleClient: /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/,
  githubClient: /^[A-Za-z0-9.]{10,64}$/,
};

if (!fs.existsSync(envPath)) {
  console.error('.env fehlt. Zuerst `npm run impchat:setup` ausführen.');
  process.exit(1);
}

const tty = Boolean(process.stdin.isTTY);
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: tty });
/** While true, typed characters are not echoed (secrets). */
let muted = false;
rl._writeToOutput = (text) => {
  if (!muted) rl.output.write(text);
};

/** Lines arrive as a queue, so piped input (several lines at once) is not lost. */
const queued = [];
const waiting = [];
rl.on('line', (line) => (waiting.length ? waiting.shift()(line) : queued.push(line)));
rl.on('close', () => {
  while (waiting.length) waiting.shift()(null);
});

async function readLine(prompt) {
  process.stdout.write(prompt);
  const line = queued.length ? queued.shift() : await new Promise((resolve) => waiting.push(resolve));
  if (line === null) throw new Error('Eingabe beendet.');
  return line.trim();
}

async function ask(question, fallback = '') {
  const hint = fallback ? ` [${fallback}]` : '';
  return (await readLine(`${question}${hint}: `)) || fallback;
}

async function askSecret(question) {
  muted = true;
  try {
    return await readLine(`${question} (Eingabe bleibt unsichtbar): `);
  } finally {
    muted = false;
    if (tty) process.stdout.write('\n');
  }
}

async function askValid(question, pattern, { secret = false, fallback = '' } = {}) {
  for (let i = 0; i < 3; i++) {
    const value = secret ? await askSecret(question) : await ask(question, fallback);
    if (pattern.test(value)) return value;
    console.log('  Das Format passt nicht. Bitte den Wert genau so kopieren, wie er angezeigt wird.');
  }
  throw new Error('Abgebrochen: kein gültiger Wert.');
}

async function yes(question, fallback = true) {
  const answer = (await ask(`${question} (j/n)`, fallback ? 'j' : 'n')).toLowerCase();
  return answer.startsWith('j') || answer.startsWith('y');
}

/** Reads the first active KEY=value line of .env. */
function readEnv(text, key) {
  const line = text.split(/\r?\n/).find((l) => l.startsWith(`${key}=`));
  return line ? line.slice(key.length + 1).trim().replace(/^"(.*)"$/, '$1') : '';
}

/** Sets KEY=value on its first active line, or appends it. Values are pre-validated (no newlines). */
function writeEnv(values) {
  const lines = fs.readFileSync(envPath, 'utf8').replace(/\n$/, '').split('\n');
  for (const [key, value] of Object.entries(values)) {
    const index = lines.findIndex((l) => l.startsWith(`${key}=`));
    if (index === -1) lines.push(`${key}=${value}`);
    else lines[index] = `${key}=${value}`;
  }
  fs.writeFileSync(envPath, `${lines.join('\n')}\n`, { mode: 0o600 });
  fs.chmodSync(envPath, 0o600);
}

function baseUrl(text) {
  const raw = readEnv(text, 'DOMAIN_SERVER') || 'http://localhost:3080';
  const url = new URL(raw);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('DOMAIN_SERVER muss mit http:// oder https:// beginnen.');
  return url.origin + url.pathname.replace(/\/+$/, '');
}

const callback = (base, server) => `${base}/api/mcp/${server}/oauth/callback`;

async function azureCliReady() {
  if (process.platform === 'win32') return false;
  try {
    await run('az', ['version', '--output', 'none'], { timeout: 30000 });
    return true;
  } catch {
    return false;
  }
}

async function az(args) {
  const { stdout } = await run('az', [...args, '--output', 'tsv'], { timeout: 120000 });
  return stdout.trim();
}

async function azLogin() {
  try {
    return await az(['account', 'show', '--query', 'tenantId']);
  } catch {
    console.log('  Ein Browserfenster öffnet sich für die Anmeldung bei Microsoft …');
    await new Promise((resolve, reject) => {
      const child = spawn('az', ['login', '--allow-no-subscriptions', '--output', 'none'], { stdio: 'inherit' });
      child.on('error', reject);
      child.on('close', (code) => (code === 0 ? resolve() : reject(new Error('Anmeldung abgebrochen.'))));
    });
    return az(['account', 'show', '--query', 'tenantId']);
  }
}

async function microsoft(base) {
  const redirect = callback(base, 'microsoft365');
  console.log('\n== Microsoft 365 ==');

  if ((await azureCliReady()) && (await yes('Automatisch mit der Azure CLI einrichten (Firmenkonto mit Admin-Rechten)?'))) {
    const tenant = await azLogin();
    if (!GUID.test(tenant)) throw new Error('Mandanten-ID nicht lesbar.');
    const appId = await az([
      'ad', 'app', 'create',
      '--display-name', 'IMP-Chat',
      '--sign-in-audience', 'AzureADMyOrg',
      '--web-redirect-uris', redirect,
      '--query', 'appId',
    ]);
    if (!GUID.test(appId)) throw new Error('App-Registrierung fehlgeschlagen.');
    const secret = await az([
      'ad', 'app', 'credential', 'reset',
      '--id', appId,
      '--display-name', 'impchat',
      '--years', '2',
      '--query', 'password',
    ]);
    if (!SECRET.test(secret)) throw new Error('Clientschlüssel nicht lesbar.');
    console.log(`  App „IMP-Chat“ angelegt (Client-ID ${appId}). Der Schlüssel läuft in 2 Jahren ab.`);
    return { MS365_TENANT_ID: tenant, MS365_CLIENT_ID: appId, MS365_CLIENT_SECRET: secret };
  }

  console.log(`
  1. Öffne https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade
     → „Neue Registrierung“ (Anmeldung mit Firmen- oder privatem Microsoft-Konto)
  2. Name: IMP-Chat
     Kontotypen: „Konten in einem beliebigen Organisationsverzeichnis und persönliche Microsoft-Konten“
       (nur Firmenkonten deiner Organisation: „Nur Konten in diesem Organisationsverzeichnis“)
     Umleitungs-URI: Plattform „Web“, Adresse:
       ${redirect}
  3. Registrieren. Die „Anwendungs-ID (Client)“ kopieren.
  4. Zertifikate & Geheimnisse → Neuer geheimer Clientschlüssel → den „Wert“ kopieren.`);
  const MS365_CLIENT_ID = await askValid('Anwendungs-ID (Client)', PATTERNS.msClient);
  const MS365_CLIENT_SECRET = await askValid('Wert des Clientschlüssels', SECRET, { secret: true });
  const MS365_TENANT_ID = await askValid(
    'Mandant: „common“ für alle Konten, sonst die Verzeichnis-ID (Mandanten-ID)',
    PATTERNS.msTenant,
    { fallback: 'common' },
  );
  return { MS365_TENANT_ID, MS365_CLIENT_ID, MS365_CLIENT_SECRET };
}

async function google(base) {
  const apis = [
    'gmail.googleapis.com', 'drive.googleapis.com', 'calendar-json.googleapis.com', 'docs.googleapis.com',
    'sheets.googleapis.com', 'slides.googleapis.com', 'forms.googleapis.com', 'tasks.googleapis.com',
  ].join(',');
  console.log(`
== Google Workspace ==
  1. APIs einschalten (Projekt wählen oder anlegen, dann „Aktivieren“):
       https://console.cloud.google.com/flows/enableapi?apiid=${apis}
  2. Zustimmungsbildschirm: https://console.cloud.google.com/auth/branding
     App-Name IMP-Chat, Zielgruppe „Intern“ (Google-Workspace-Firma) oder „Extern“
     (bei „Extern“ unter „Zielgruppe“ die eigenen Konten als Testnutzer eintragen).
  3. Client anlegen: https://console.cloud.google.com/auth/clients → „Client erstellen“
     Anwendungstyp „Webanwendung“, Name IMP-Chat, autorisierte Weiterleitungs-URI:
       ${callback(base, 'google-workspace')}
  4. Client-ID und Clientschlüssel kopieren.`);
  const GOOGLE_WORKSPACE_CLIENT_ID = await askValid('Client-ID', PATTERNS.googleClient);
  const GOOGLE_WORKSPACE_CLIENT_SECRET = await askValid('Clientschlüssel', SECRET, { secret: true });
  return { GOOGLE_WORKSPACE_CLIENT_ID, GOOGLE_WORKSPACE_CLIENT_SECRET };
}

async function github(base) {
  console.log(`
== GitHub ==
  1. Öffne https://github.com/settings/applications/new
     (für eine Organisation: Organisation → Settings → Developer settings → OAuth Apps)
  2. Application name: IMP-Chat
     Homepage URL: ${base}
     Authorization callback URL: ${callback(base, 'github')}
  3. „Register application“, dann die Client ID kopieren und „Generate a new client secret“.`);
  const GITHUB_MCP_CLIENT_ID = await askValid('Client ID', PATTERNS.githubClient);
  const GITHUB_MCP_CLIENT_SECRET = await askValid('Client secret', SECRET, { secret: true });
  return { GITHUB_MCP_CLIENT_ID, GITHUB_MCP_CLIENT_SECRET };
}

const SERVICES = {
  microsoft: { label: 'Microsoft 365 (Outlook, Kalender, OneDrive, To Do)', setup: microsoft, profile: 'microsoft' },
  google: { label: 'Google Workspace (Gmail, Drive, Kalender, Docs)', setup: google, profile: 'google' },
  github: { label: 'GitHub', setup: github },
};

async function main() {
  const text = fs.readFileSync(envPath, 'utf8');
  const base = baseUrl(text);
  console.log(`IMP-Chat-Adresse: ${base} (aus DOMAIN_SERVER in .env)`);

  let chosen = process.argv.slice(2).filter((name) => name in SERVICES);
  if (chosen.length === 0) {
    for (const [name, service] of Object.entries(SERVICES)) {
      if (await yes(`${service.label} verbinden?`, name !== 'github')) chosen.push(name);
    }
  }

  const profiles = new Set(readEnv(text, 'COMPOSE_PROFILES').split(',').map((p) => p.trim()).filter(Boolean));
  for (const name of chosen) {
    const service = SERVICES[name];
    const values = await service.setup(base);
    if (service.profile) profiles.add(service.profile);
    writeEnv({ ...values, COMPOSE_PROFILES: [...profiles].join(',') });
    console.log(`  ✓ ${service.label}: in .env gespeichert.`);
  }

  if (chosen.length === 0) {
    console.log('Nichts ausgewählt.');
    return;
  }
  console.log(`
Fertig. Jetzt (neu) starten:  npm run impchat:up

Danach klickt jede Person einmal auf „Verbinden“ und meldet sich mit dem eigenen Konto an:
Chat → Werkzeug-Menü (MCP-Server) → ${chosen.map((n) => ({ microsoft: 'Microsoft 365', google: 'Google Workspace', github: 'GitHub' })[n]).join(' / ')} → Verbinden.
IMP-Chat erneuert die Anmeldung danach selbst, auch für geplante Automatisierungen.`);
}

main()
  .catch((error) => {
    console.error(`\nFehler: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => rl.close());
