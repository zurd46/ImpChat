#!/usr/bin/env node
/**
 * Builds the Teams app package (teams-app.zip) for the IMP-Chat bot:
 * manifest.json plus the two icons, ready for "Upload a custom app" in Teams.
 * Reads TEAMS_APP_ID and DOMAIN_CLIENT (or TEAMS_APP_URL) from .env or the environment.
 * Usage: node scripts/impchat/teams-app.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function readEnv() {
  const values = { ...process.env };
  const file = path.join(root, '.env');
  if (!fs.existsSync(file)) return values;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
    if (m && values[m[1]] == null) values[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return values;
}

const env = readEnv();
const id = (env.TEAMS_APP_ID ?? '').trim();
const site = (env.TEAMS_APP_URL || env.DOMAIN_CLIENT || '').trim().replace(/\/+$/, '');
const title = (env.APP_TITLE || 'IMP-Chat').trim().slice(0, 30);

if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
  console.error("TEAMS_APP_ID must be the Azure bot's Microsoft App ID (a GUID).");
  process.exit(1);
}
if (!site.startsWith('https://')) {
  console.error('DOMAIN_CLIENT (or TEAMS_APP_URL) must be an https:// address.');
  process.exit(1);
}

const manifest = {
  $schema: 'https://developer.microsoft.com/json-schemas/teams/v1.19/MicrosoftTeams.schema.json',
  manifestVersion: '1.19',
  version: '1.0.0',
  id,
  developer: {
    name: title,
    websiteUrl: site,
    privacyUrl: site,
    termsOfUseUrl: site,
  },
  name: { short: title, full: `${title} Assistent` },
  description: {
    short: 'Dein IMP-Chat-Agent in Teams.',
    full: 'Stellt Fragen an einen IMP-Chat-Agenten. Aktionen, die eine Freigabe brauchen, führt der Bot in Teams nicht aus.',
  },
  icons: { color: 'color.png', outline: 'outline.png' },
  accentColor: '#129A78',
  bots: [{ botId: id, scopes: ['personal'], supportsFiles: false, isNotificationOnly: false }],
  permissions: ['identity', 'messageTeamMembers'],
  validDomains: [new URL(site).hostname],
};

/** Minimal ZIP writer (stored entries, no compression). */
function zip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const file = Buffer.from(name);
    const crc = zlib.crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(file.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(file.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, file, data);
    centrals.push(central, file);
    offset += local.length + file.length + data.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

const icons = path.join(root, 'utils', 'teams', 'app');
const target = path.join(root, 'teams-app.zip');
fs.writeFileSync(
  target,
  zip([
    ['manifest.json', Buffer.from(JSON.stringify(manifest, null, 2))],
    ['color.png', fs.readFileSync(path.join(icons, 'color.png'))],
    ['outline.png', fs.readFileSync(path.join(icons, 'outline.png'))],
  ]),
);
console.log(
  `Created ${path.relative(root, target)}. Upload it in Teams: Apps > Manage your apps > Upload an app.`,
);
