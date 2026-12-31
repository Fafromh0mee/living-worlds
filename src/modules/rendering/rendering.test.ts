import assert from 'node:assert/strict';
import test from 'node:test';
import { RenderMetrics } from './metrics.ts';
import { runMockAvatarBenchmark } from './mock-benchmark.ts';

test('render metrics computes percentiles and browser memory is optional', () => {
  const metrics = new RenderMetrics();
  metrics.begin(0);
  metrics.record(10, 1, 16); metrics.record(20, 2, 32); metrics.record(30, 2, 48);
  const report = metrics.report(3);
  assert.equal(report.frames, 3);
  assert.equal(report.p50FrameMs, 20);
  assert.equal(report.p95FrameMs, 30);
  assert.equal(report.p99FrameMs, 30);
  assert.equal(report.peakAvatars, 2);
  assert.equal(report.elapsedSeconds, .048);
});

test('render FPS starts at first sample and reset starts a new interval', () => {
  const metrics = new RenderMetrics();
  metrics.record(4, 1, 1000); metrics.record(4, 1, 1100);
  assert.equal(metrics.report(1).elapsedSeconds, .1);
  assert.equal(metrics.report(1).renderFps, 10);
  metrics.reset();
  metrics.record(4, 1, 5000); metrics.record(4, 1, 5100);
  assert.equal(metrics.report(1).elapsedSeconds, .1);
  assert.equal(metrics.report(1).renderFps, 10);
});

test('mock benchmark covers requested crowd sizes with bounded reports', () => {
  const reports = runMockAvatarBenchmark([1, 5, 10, 20, 50], 12);
  assert.deepEqual(reports.map((report) => report.avatars), [1, 5, 10, 20, 50]);
  assert.ok(reports.every((report) => report.frames === 12 && report.peakAvatars === report.avatars));
  assert.ok(reports.every((report) => report.p50FrameMs >= 0 && report.p95FrameMs >= report.p50FrameMs));
  assert.throws(() => runMockAvatarBenchmark([], 1), RangeError);
});
