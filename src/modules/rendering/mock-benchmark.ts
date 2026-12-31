import type { TrackedPerson, TrackingFrame } from '../../shared/contracts.ts';
import { RenderMetrics } from './metrics.ts';

export interface MockBenchmarkRow {
  readonly avatars: number;
  readonly frames: number;
  readonly renderFps: number;
  readonly p50FrameMs: number;
  readonly p95FrameMs: number;
  readonly peakAvatars: number;
  readonly jsHeapUsedMb: number | null;
}

const person = (index: number): TrackedPerson => ({
  id: `track-${index + 1}`,
  face: { x: (index % 10) / 10, y: Math.floor(index / 10) / 5, width: .08, height: .12 },
  center: { x: (index % 10) / 10 + .04, y: Math.floor(index / 10) / 5 + .06 },
  confidence: .9, state: 'visible', firstSeenAtMs: 0, lastSeenAtMs: 0,
});

/** Deterministic CPU-side budget benchmark. It is a scheduling/telemetry smoke test, not GPU proof. */
export function runMockAvatarBenchmark(counts = [1, 5, 10, 20, 50], frames = 180): MockBenchmarkRow[] {
  if (!counts.length || counts.some((count) => !Number.isInteger(count) || count < 1) || !Number.isInteger(frames) || frames < 1) {
    throw new RangeError('Mock benchmark requires positive avatar counts and frame count');
  }
  return counts.map((count) => {
    const metrics = new RenderMetrics();
    const people = Array.from({ length: count }, (_, index) => person(index));
    const tracking: TrackingFrame = { frameId: 0, capturedAtMs: 0, sourceSize: { width: 640, height: 480 }, coordinateSpace: 'mirrored-normalized', people };
    for (let frame = 0; frame < frames; frame++) {
      const started = performance.now();
      // Exercise the same normalized coordinate and avatar-count traversal as the renderer.
      let accumulator = 0;
      for (const visitor of tracking.people) accumulator += visitor.center.x + visitor.face.height + frame * .000001;
      if (!Number.isFinite(accumulator)) throw new Error('Mock renderer produced non-finite state');
      metrics.record(Math.max(.01, performance.now() - started), count, frame * (1000 / 60));
    }
    const report = metrics.report(count);
    return { avatars: count, frames: report.frames, renderFps: report.renderFps, p50FrameMs: report.p50FrameMs,
      p95FrameMs: report.p95FrameMs, peakAvatars: report.peakAvatars, jsHeapUsedMb: report.jsHeapUsedMb };
  });
}
