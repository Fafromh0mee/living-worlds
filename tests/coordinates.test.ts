import assert from 'node:assert/strict';
import test from 'node:test';
import { toMirroredBox } from '../src/shared/coordinates.ts';

test('camera-left becomes screen-right without flipping y', () => {
  const box = toMirroredBox({ x: 10, y: 20, width: 20, height: 40 }, { width: 100, height: 200 });
  for (const [key, expected] of Object.entries({ x: .7, y: .1, width: .2, height: .2 })) {
    assert.ok(Math.abs(box[key as keyof typeof box] - expected) < 1e-12);
  }
});

test('clips out-of-frame boxes before mirroring', () => {
  assert.deepEqual(toMirroredBox({ x: -50, y: 50, width: 100, height: 100 }, { width: 100, height: 100 }),
    { x: .5, y: .5, width: .5, height: .5 });
  assert.deepEqual(toMirroredBox({ x: 110, y: 110, width: 20, height: 20 }, { width: 100, height: 100 }),
    { x: 0, y: 1, width: 0, height: 0 });
});

test('invalid dimensions and nonfinite boxes are rejected', () => {
  const box = { x: 0, y: 0, width: 10, height: 10 };
  for (const width of [0, -1, NaN, Infinity]) {
    assert.throws(() => toMirroredBox(box, { width, height: 100 }), RangeError);
  }
  assert.throws(() => toMirroredBox({ ...box, x: NaN }, { width: 100, height: 100 }), RangeError);
  assert.throws(() => toMirroredBox({ ...box, width: -1 }, { width: 100, height: 100 }), RangeError);
});
