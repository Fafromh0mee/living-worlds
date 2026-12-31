import test from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTER_MANIFEST, MOMO_CHARACTER_ID, SPROUT_CHARACTER_ID, characterForTrack, validateCharacterManifest } from './character-manifest.ts';

test('character manifest is valid and track selection is stable', () => {
  assert.deepEqual(validateCharacterManifest(CHARACTER_MANIFEST), []);
  assert.equal(CHARACTER_MANIFEST.defaultCharacterId, MOMO_CHARACTER_ID);
  const momo = CHARACTER_MANIFEST.characters.find((entry) => entry.id === MOMO_CHARACTER_ID)!;
  assert.equal(momo.clips.idle, 'Stand_and_Chat'); assert.equal(momo.clips.walk, 'Walking');
  const sprout = CHARACTER_MANIFEST.characters.find((entry) => entry.id === SPROUT_CHARACTER_ID)!;
  assert.equal(sprout.file, '/models/sprout.glb'); assert.notEqual(momo.license.checksum, sprout.license.checksum);
  assert.equal(characterForTrack('track-42').id, characterForTrack('track-42').id);
});
