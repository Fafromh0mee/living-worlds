import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { CHARACTER_MANIFEST } from '../src/modules/rendering/character-manifest.ts';
import { validateGlbBuffer } from '../src/modules/rendering/asset-validation.ts';

const strict = process.argv.includes('--strict');
const results = [];
for (const entry of CHARACTER_MANIFEST.characters) {
  try { results.push({ id: entry.id, ...validateGlbBuffer((await readFile(resolve(process.cwd(), 'public', entry.file.slice(1)))).buffer, entry) }); }
  catch { results.push({ id: entry.id, valid: false, errors: [`missing local file: ${entry.file}`], warnings: [], animationNames: [], skinCount: 0 }); }
}
console.log(JSON.stringify(results, null, 2));
if (strict && results.some((result) => !result.valid)) process.exitCode = 1;
