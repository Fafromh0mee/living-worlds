import test from 'node:test';
import assert from 'node:assert/strict';
import { validateGlbBuffer } from './asset-validation.ts';
import { CHARACTER_MANIFEST } from './character-manifest.ts';

test('GLB validator rejects non-GLB input without throwing', () => {
  const result = validateGlbBuffer(new ArrayBuffer(0), CHARACTER_MANIFEST.characters[0]);
  assert.equal(result.valid, false);
  assert.match(result.errors[0], /GLB/i);
});
