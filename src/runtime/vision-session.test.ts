import assert from 'node:assert/strict';
import test from 'node:test';
import { VisionSession } from './vision-session.ts';
import { VisionMetrics } from './metrics.ts';
import { SpatialTracker } from '../modules/tracking/index.ts';
import type { CameraFrame, CameraSource, DetectionFrame, FaceDetector } from '../shared/contracts.ts';

test('stop aborts in-flight inference, closes its frame, and releases the source once', async () => {
  const originalRequest = globalThis.requestAnimationFrame;
  const originalCancel = globalThis.cancelAnimationFrame;
  let tick!: FrameRequestCallback;
  globalThis.requestAnimationFrame = (callback) => { tick = callback; return 1; };
  globalThis.cancelAnimationFrame = () => {};
  let closed = 0; let stopped = 0; let disposed = 0;
  let detecting!: () => void;
  const entered = new Promise<void>((resolve) => { detecting = resolve; });
  const source: CameraSource = {
    start: async () => ({ width: 640, height: 480 }),
    capture: async (): Promise<CameraFrame> => ({ frameId: 1, capturedAtMs: performance.now(), sourceSize: { width: 640, height: 480 },
      bitmap: { close: () => { closed++; } } as ImageBitmap }),
    stop: () => { stopped++; },
  };
  const detector: FaceDetector = {
    kind: 'yunet', initialize: async () => {},
    detect: async (_, signal) => new Promise<DetectionFrame>((_, reject) => {
      detecting(); signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
    }), dispose: async () => { disposed++; },
  };
  try {
    const session = new VisionSession({ source, detector, tracker: new SpatialTracker(), metrics: new VisionMetrics(),
      detectionFps: 15, debugFps: 30, onSourceSize() {}, onCapture() {}, onDetection() {}, onPaint() {}, onStats() {},
      onComplete() {}, onError(error) { throw error; } });
    await session.start(); tick(performance.now()); await entered;
    await session.stop(); await session.stop();
    assert.equal(closed, 1); assert.equal(stopped, 1); assert.equal(disposed, 1);
  } finally {
    globalThis.requestAnimationFrame = originalRequest; globalThis.cancelAnimationFrame = originalCancel;
  }
});
