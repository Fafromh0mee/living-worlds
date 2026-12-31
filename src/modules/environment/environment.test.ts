import assert from 'node:assert/strict';
import test from 'node:test';
import { ENVIRONMENT_MANIFEST, validateEnvironmentManifest } from './manifest.ts';

test('environment manifest is local and 16:9', () => {
  assert.deepEqual(validateEnvironmentManifest(), []);
  assert.equal(ENVIRONMENT_MANIFEST.stageAspect, 16 / 9);
  assert.ok(ENVIRONMENT_MANIFEST.assets.every((asset) => asset.path.startsWith('/')));
});
