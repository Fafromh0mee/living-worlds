import assert from 'node:assert/strict';
import test from 'node:test';
import { IndependentRenderLoop } from './render-loop.ts';
import type { SceneRenderer, SceneSnapshot } from '../shared/contracts.ts';

test('30 FPS limiter is deterministic against a 60 Hz rAF', () => {
  const originalRequest = globalThis.requestAnimationFrame; const originalCancel = globalThis.cancelAnimationFrame;
  let callback!: FrameRequestCallback; let renders = 0;
  const renderer: SceneRenderer = { resize() {}, render() { renders++; }, dispose() {} };
  const canvas = { width: 320, height: 180, clientWidth: 320, clientHeight: 180 } as HTMLCanvasElement;
  const snapshot = { nowMs: 0, deltaSeconds: 0, tracking: { frameId: 1, capturedAtMs: 0, coordinateSpace: 'mirrored-normalized', sourceSize: { width: 1, height: 1 }, people: [] }, world: { id: 'living-garden', dayPhase: .5 }, companions: [] } as SceneSnapshot;
  globalThis.requestAnimationFrame = (next) => { callback = next; return 1; }; globalThis.cancelAnimationFrame = () => {};
  try {
    const loop = new IndependentRenderLoop(renderer, canvas, () => ({ width: 320, height: 180, pixelRatio: 1 }), 30); loop.publish(snapshot); loop.start();
    for (let time = 0; time <= 1000; time += 1000 / 60) callback(time);
    assert.equal(renders, 30); loop.stop();
  } finally { globalThis.requestAnimationFrame = originalRequest; globalThis.cancelAnimationFrame = originalCancel; }
});
