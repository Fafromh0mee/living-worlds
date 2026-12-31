import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeYuNet, DEFAULT_DECODE, letterboxFor, rgbaToBgr, YUNET_SIZE } from './yunet-codec.ts';
import type { HeadTensor } from './yunet-codec.ts';

function blank() {
  const heads: Record<string, HeadTensor> = {};
  for (const stride of [8, 16, 32]) for (const [name, channels] of [['cls', 1], ['obj', 1], ['bbox', 4], ['kps', 10]] as const) {
    const anchors = (640 / stride) ** 2;
    heads[`${name}_${stride}`] = { dims: [1, anchors, channels], data: new Float32Array(anchors * channels) };
  }
  return heads;
}
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-5, `${a} != ${b}`);

test('preprocessing is raw BGR planar, not RGB or divided by 255', () => {
  const rgba = new Uint8ClampedArray(YUNET_SIZE * YUNET_SIZE * 4);
  rgba.set([10, 20, 30, 255, 40, 50, 60, 255]);
  const data = rgbaToBgr(rgba);
  const plane = 640 * 640;
  assert.deepEqual([...data.slice(0, 2)], [30, 60]);
  assert.deepEqual([...data.slice(plane, plane + 2)], [20, 50]);
  assert.deepEqual([...data.slice(plane * 2, plane * 2 + 2)], [10, 40]);
  assert.equal(data.at(-1), 0);
  assert.throws(() => rgbaToBgr(new Uint8Array(4)), RangeError);
});

test('named stride heads decode probabilities, anchors, scale and anatomical landmarks', () => {
  const outputs = blank();
  const i = 3 * 80 + 4;
  outputs.cls_8.data[i] = .81; outputs.obj_8.data[i] = 1;
  outputs.bbox_8.data.set([.25, .5, Math.log(2), Math.log(3)], i * 4);
  outputs.kps_8.data.set([0, 0, 1, 0, .5, .5, 0, 1, 1, 1], i * 10);
  const faces = decodeYuNet(outputs, letterboxFor({ width: 1280, height: 720 }));
  assert.equal(faces.length, 1);
  near(faces[0].confidence, .9);
  near(faces[0].boxPx.x, 52); near(faces[0].boxPx.y, 32);
  near(faces[0].boxPx.width, 32); near(faces[0].boxPx.height, 48);
  assert.deepEqual(faces[0].landmarksPx?.rightEye, { x: 64, y: 48 });
  assert.deepEqual(faces[0].landmarksPx?.leftEye, { x: 80, y: 48 });
});

test('decodes all three strides and suppresses overlapping boxes, not separate faces', () => {
  const outputs = blank();
  // Same model-space box at stride 8 and 16, another face at stride 32.
  for (const [stride, row, col, size] of [[8, 10, 10, 32], [16, 5, 5, 32], [32, 10, 10, 32]]) {
    const i = row * (640 / stride) + col;
    outputs[`cls_${stride}`].data[i] = 1; outputs[`obj_${stride}`].data[i] = 1;
    outputs[`bbox_${stride}`].data.set([0, 0, Math.log(size / stride), Math.log(size / stride)], i * 4);
  }
  const transform = letterboxFor({ width: 640, height: 640 });
  assert.equal(decodeYuNet(outputs, transform).length, 2);
  assert.equal(decodeYuNet(outputs, transform, { ...DEFAULT_DECODE, maxFaces: 1 }).length, 1);
});

test('padding-only, nonfinite and below-threshold candidates are rejected', () => {
  const outputs = blank();
  const i = 70 * 80 + 40;
  outputs.cls_8.data[i] = 1; outputs.obj_8.data[i] = 1;
  assert.equal(decodeYuNet(outputs, letterboxFor({ width: 1280, height: 720 })).length, 0);
  outputs.bbox_8.data[i * 4] = Infinity;
  assert.equal(decodeYuNet(outputs, letterboxFor({ width: 640, height: 640 })).length, 0);
  assert.equal(decodeYuNet(blank(), letterboxFor({ width: 640, height: 640 })).length, 0);
});

test('unsupported output schemas and invalid inputs fail explicitly', () => {
  const outputs = blank();
  outputs.cls_8 = { data: outputs.cls_8.data, dims: [1, 1, 6400] };
  assert.throws(() => decodeYuNet(outputs, letterboxFor({ width: 640, height: 640 })), /Unsupported/);
  assert.throws(() => letterboxFor({ width: 0, height: 10 }), RangeError);
  assert.throws(() => decodeYuNet(blank(), letterboxFor({ width: 640, height: 640 }), { ...DEFAULT_DECODE, scoreThreshold: 0 }), RangeError);
  assert.deepEqual(letterboxFor({ width: 1920, height: 1080 }),
    { source: { width: 1920, height: 1080 }, resizedWidth: 640, resizedHeight: 360 });
});
