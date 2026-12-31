import test from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTER_MANIFEST, characterForTrack, validateCharacterManifest } from './character-manifest.ts';

test('character manifest is valid and track selection is stable', () => {
  assert.deepEqual(validateCharacterManifest(CHARACTER_MANIFEST), []);
  assert.equal(characterForTrack('track-42').id, characterForTrack('track-42').id);
});
