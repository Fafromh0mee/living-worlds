export interface RenderReport {
  readonly frames: number;
  readonly elapsedSeconds: number;
  readonly renderFps: number;
  readonly meanFrameMs: number;
  readonly p50FrameMs: number;
  readonly p95FrameMs: number;
  readonly p99FrameMs: number;
  readonly activeAvatars: number;
  readonly peakAvatars: number;
  readonly jsHeapUsedMb: number | null;
}

const percentile = (values: readonly number[], fraction: number) => {
  if (!values.length) return 0;
  const ordered = [...values].sort((a, b) => a - b);
  return ordered[Math.max(0, Math.ceil(ordered.length * fraction) - 1)];
};

/** Render-only scalar telemetry. It intentionally never stores scene objects or frames. */
export class RenderMetrics {
  private readonly samples: number[] = [];
  private startedAt: number | null = null;
  private lastAt = 0;
  private frameCount = 0;
  private peak = 0;

  begin(nowMs: number) {
    if (!Number.isFinite(nowMs)) throw new RangeError('Render time must be finite');
    if (this.startedAt === null) this.startedAt = nowMs;
    this.lastAt = nowMs;
  }

  record(frameMs: number, activeAvatars: number, nowMs: number) {
    if (!(Number.isFinite(frameMs) && frameMs >= 0) || !Number.isInteger(activeAvatars) || activeAvatars < 0) {
      throw new RangeError('Invalid render sample');
    }
    if (this.startedAt === null) this.begin(nowMs);
    this.frameCount++;
    this.lastAt = nowMs;
    this.peak = Math.max(this.peak, activeAvatars);
    this.samples.push(frameMs);
    if (this.samples.length > 4096) this.samples.shift();
  }

  report(activeAvatars: number): RenderReport {
    const elapsedSeconds = this.frameCount > 1 && this.startedAt !== null ? Math.max(.001, (this.lastAt - this.startedAt) / 1000) : 0;
    const meanFrameMs = this.samples.length ? this.samples.reduce((sum, value) => sum + value, 0) / this.samples.length : 0;
    const performanceMemory = (globalThis.performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    return {
      frames: this.frameCount,
      elapsedSeconds,
      // FPS is an interval rate: N samples contain N-1 measured intervals.
      renderFps: elapsedSeconds && this.frameCount > 1 ? (this.frameCount - 1) / elapsedSeconds : 0,
      meanFrameMs,
      p50FrameMs: percentile(this.samples, .5),
      p95FrameMs: percentile(this.samples, .95),
      p99FrameMs: percentile(this.samples, .99),
      activeAvatars,
      peakAvatars: this.peak,
      jsHeapUsedMb: performanceMemory ? performanceMemory.usedJSHeapSize / 1_000_000 : null,
    };
  }

  reset() {
    this.samples.length = 0;
    this.startedAt = null;
    this.lastAt = 0;
    this.frameCount = 0;
    this.peak = 0;
  }
}
