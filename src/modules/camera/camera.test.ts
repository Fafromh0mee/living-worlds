import assert from 'node:assert/strict';
import test from 'node:test';
import { ImageFrameSource, WebcamSource } from './index.ts';

function fakeVideo() {
  return { muted: false, playsInline: false, preload: '', videoWidth: 640, videoHeight: 480,
    readyState: 4, currentTime: 1, paused: false, ended: false, srcObject: null,
    play: async () => {}, pause() {}, load() {}, removeAttribute() {} } as unknown as HTMLVideoElement;
}

test('late camera permission after stop releases every acquired track', async () => {
  let grant!: (stream: MediaStream) => void;
  let stops = 0;
  const devices = { getUserMedia: async () => new Promise<MediaStream>((resolve) => { grant = resolve; }) };
  const source = new WebcamSource({ width: 1280, height: 720 }, fakeVideo(), devices);
  const started = source.start(new AbortController().signal);
  source.stop();
  grant({ getTracks: () => [{ stop: () => { stops++; } }] } as unknown as MediaStream);
  await assert.rejects(started, { name: 'AbortError' });
  assert.equal(stops, 1);
});

test('capture is bounded, skips duplicate media times, closes late frames, stops stream', async () => {
  let stops = 0; let closes = 0; let finishBitmap!: (bitmap: ImageBitmap) => void;
  const original = globalThis.createImageBitmap;
  globalThis.createImageBitmap = (() => new Promise<ImageBitmap>((resolve) => { finishBitmap = resolve; })) as typeof createImageBitmap;
  try {
    const video = fakeVideo();
    const source = new WebcamSource({ width: 640, height: 480 }, video, {
      getUserMedia: async () => ({ getTracks: () => [{ stop: () => { stops++; } }] } as unknown as MediaStream),
    });
    const abort = new AbortController();
    await source.start(abort.signal);
    const capture = source.capture();
    assert.equal(await source.capture(), null);
    finishBitmap({ width: 640, height: 480, close: () => { closes++; } } as ImageBitmap);
    const frame = await capture;
    assert.ok(frame); frame.bitmap.close();
    assert.equal(await source.capture(), null);
    video.currentTime = 2;
    const late = source.capture();
    abort.abort();
    finishBitmap({ close: () => { closes++; } } as ImageBitmap);
    assert.equal(await late, null);
    assert.equal(stops, 1); assert.equal(closes, 2);
    assert.equal(await source.capture(), null);
  } finally { globalThis.createImageBitmap = original; }
});


test('stop during still-image decoding closes the late bitmap without starting a source', async () => {
  const original = globalThis.createImageBitmap;
  let decode!: (bitmap: ImageBitmap) => void;
  let closes = 0;
  globalThis.createImageBitmap = (() => new Promise<ImageBitmap>((resolve) => { decode = resolve; })) as typeof createImageBitmap;
  try {
    const source = new ImageFrameSource(new File([], 'fixture.png', { type: 'image/png' }));
    const pending = source.start(new AbortController().signal);
    source.stop();
    decode({ width: 100, height: 100, close: () => { closes++; } } as ImageBitmap);
    await assert.rejects(pending, { name: 'AbortError' });
    assert.equal(closes, 1);
    assert.equal(await source.capture(), null);
  } finally { globalThis.createImageBitmap = original; }
});
