/**
 * Validates impchat.yaml against LibreChat's own config schema and reports keys the schema
 * would silently drop (typos, removed options). Exit code 1 on any problem.
 * Usage: npx tsx scripts/impchat/validate-config.mts [impchat.yaml]
 */
import fs from 'node:fs';
import * as yaml from 'js-yaml';
import { configSchema } from '../../packages/data-provider/src/config';

const file = process.argv[2] ?? 'impchat.yaml';
const raw = yaml.load(fs.readFileSync(file, 'utf8'));
const result = configSchema.safeParse(raw);

if (!result.success) {
  console.error(`${file}: invalid`);
  for (const issue of result.error.issues) console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}

const dropped: string[] = [];
function compare(input: unknown, parsed: unknown, path: string): void {
  if (Array.isArray(input) && Array.isArray(parsed)) {
    input.forEach((item, i) => compare(item, parsed[i], `${path}${i}.`));
  } else if (input && typeof input === 'object' && !Array.isArray(input)) {
    for (const [key, value] of Object.entries(input)) {
      if (!parsed || typeof parsed !== 'object' || !(key in parsed)) dropped.push(path + key);
      else compare(value, (parsed as Record<string, unknown>)[key], `${path}${key}.`);
    }
  }
}
compare(raw, result.data, '');

if (dropped.length) {
  console.error(`${file}: unknown keys (ignored by LibreChat):`);
  for (const key of dropped) console.error(`  - ${key}`);
  process.exit(1);
}
console.log(`${file}: valid`);
