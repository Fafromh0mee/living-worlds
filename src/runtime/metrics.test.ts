import assert from 'node:assert/strict';
import test from 'node:test';
import { VisionMetrics } from './metrics.ts';

test('excludes warmup and retains only bounded scalar timing/count data', () => {
  const metrics = new VisionMetrics(1, 0);
  for (let i = 0; i < 5000; i++) metrics.record({ frameId: i, capturedAtMs: i * 100,
    sourceSize: { width: 10, height: 10 }, faces: [], inferenceMs: i === 0 ? 999 : 10 }, i * 100 + 15);
  const report = metrics.report(30, 2);
  assert.equal(report.measuredFrames, 4999); assert.equal(report.percentileWindowFrames, 4096);
  assert.equal(report.meanInferenceMs, 10); assert.equal(report.p95InferenceMs, 10);
  assert.equal(report.p95CaptureToResultMs, 15); assert.equal(report.framesAtExpectedCount, 1);
  assert.equal(report.debugFps, 30); assert.equal(report.skippedBusyTicks, 2);
  assert.ok(!JSON.stringify(report).includes('track-'));
});
