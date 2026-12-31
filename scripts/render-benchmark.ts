import { runMockAvatarBenchmark } from '../src/modules/rendering/mock-benchmark.ts';

const reports = runMockAvatarBenchmark([1, 5, 10, 20, 50], 600);
console.table(reports.map((report) => ({
  avatars: report.avatars,
  frames: report.frames,
  renderFps: report.renderFps.toFixed(1),
  p50FrameMs: report.p50FrameMs.toFixed(3),
  p95FrameMs: report.p95FrameMs.toFixed(3),
  memoryMb: report.jsHeapUsedMb?.toFixed(1) ?? 'n/a',
})));
