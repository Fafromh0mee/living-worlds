import assert from 'node:assert/strict';
import test from 'node:test';
import { WorkerFaceDetector } from './index.ts';
import type { VisionRequest, VisionResponse } from './protocol.ts';
import type { CameraFrame } from '../../shared/contracts.ts';

class FakeWorker {
  onmessage: ((event: MessageEvent<VisionResponse>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  requests: VisionRequest[] = [];
  terminated = false;
  autoInitialize = true;
  postMessage(request: VisionRequest) {
    this.requests.push(request);
    if (request.type === 'initialize' && this.autoInitialize) queueMicrotask(() => this.reply({ id: request.id }));
  }
  reply(message: VisionResponse) { this.onmessage?.({ data: message } as MessageEvent<VisionResponse>); }
  terminate() { this.terminated = true; }
}
const options = { modelUrl: '/models/yunet.onnx', runtimeBaseUrl: 'http://localhost/runtime/' };
const frame = (bitmap: ImageBitmap): CameraFrame => ({ bitmap, frameId: 1, capturedAtMs: 10, sourceSize: { width: 640, height: 480 } });

test('worker adapter has one pending inference and borrows the caller bitmap', async () => {
  const originalCreate = globalThis.createImageBitmap;
  let cloneCloses = 0; let originalCloses = 0;
  const bitmap = { close: () => { originalCloses++; } } as ImageBitmap;
  globalThis.createImageBitmap = (async () => ({ width: 640, height: 480, close: () => { cloneCloses++; } })) as typeof createImageBitmap;
  try {
    const worker = new FakeWorker();
    const detector = new WorkerFaceDetector(options, () => worker as unknown as Worker);
    const signal = new AbortController().signal;
    await detector.initialize(signal);
    const request = detector.detect(frame(bitmap), signal);
    await Promise.resolve();
    await assert.rejects(detector.detect(frame(bitmap), signal), /in flight/);
    worker.reply({ id: 2, result: { frameId: 1, capturedAtMs: 10, sourceSize: { width: 640, height: 480 }, faces: [], inferenceMs: 5 } });
    assert.equal((await request).frameId, 1);
    assert.equal(cloneCloses, 1); assert.equal(originalCloses, 0);
    bitmap.close(); assert.equal(originalCloses, 1);
    await detector.dispose(); await detector.dispose(); assert.ok(worker.terminated);
  } finally { globalThis.createImageBitmap = originalCreate; }
});

test('abort during worker initialization rejects promptly and terminates it', async () => {
  const worker = new FakeWorker(); worker.autoInitialize = false;
  const detector = new WorkerFaceDetector(options, () => worker as unknown as Worker);
  const abort = new AbortController();
  const pending = detector.initialize(abort.signal);
  abort.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.ok(worker.terminated);
});

test('worker initialization errors propagate without leaving a live worker', async () => {
  const worker = new FakeWorker(); worker.autoInitialize = false;
  const detector = new WorkerFaceDetector(options, () => worker as unknown as Worker);
  const pending = detector.initialize(new AbortController().signal);
  worker.reply({ id: 1, error: 'YuNet checksum mismatch' });
  await assert.rejects(pending, /checksum mismatch/);
  assert.ok(worker.terminated);
});
