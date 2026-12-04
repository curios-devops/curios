/**
 * fix-env.mjs
 * Read-only validation helper for local env files (never modifies `.env` automatically).
 * Pass `--write` explicitly to repair hard-wrapped lines in a target file if needed.
 */

import { existsSync, readFileSync, writeFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const candidates = ['.env.local', 'supabase/functions/.env'];
const shouldWrite = process.argv.includes('--write');

for (const relPath of candidates) {
  const envPath = resolve(rootDir, relPath);
  if (!existsSync(envPath)) continue;

  const content = readFileSync(envPath, 'utf8');
  const lines = content.split('\n');
  const fixed = [];
  let wrappedCount = 0;

  for (const line of lines) {
    if (line && !line.includes('=') && !line.startsWith('#') && fixed.length > 0) {
      fixed[fixed.length - 1] += line;
      wrappedCount += 1;
    } else {
      fixed.push(line);
    }
  }

  if (wrappedCount > 0) {
    if (shouldWrite) {
      writeFileSync(envPath, fixed.join('\n'), 'utf8');
      console.log(`✅ fix-env: repaired ${wrappedCount} wrapped line(s) in ${relPath}`);
    } else {
      console.warn(`⚠️  fix-env: detected ${wrappedCount} wrapped line(s) in ${relPath} (run with --write to repair)`);
    }
  } else {
    console.log(`✅ fix-env: ${relPath} is clean`);
  }
}
