import type { SceneRenderer, SceneSnapshot, ViewportSize } from '../shared/contracts.ts';
import type { RenderReport } from '../modules/rendering/metrics.ts';

export interface RendererInfo {
  readonly calls: number;
  readonly triangles: number;
  readonly canvasWidth: number;
  readonly canvasHeight: number;
}

export interface RenderTelemetry extends RenderReport {
  readonly rafIntervalP50Ms: number;
  readonly rafIntervalP95Ms: number;
  readonly droppedFramesEstimated: number;
  readonly droppedFrameEstimateBasis: 'raf-interval-over-budget';
  readonly sourceWidth: number | null;
  readonly sourceHeight: number | null;
  readonly canvasCssWidth: number;
  readonly canvasCssHeight: number;
  readonly canvasPixelWidth: number;
  readonly canvasPixelHeight: number;
  readonly drawCallsMeasured: number;
  readonly trianglesMeasured: number;
  readonly memoryMeasured: boolean;
  readonly renderFpsBasis: 'render-calls-over-raf-time';
}

interface RendererTelemetrySource extends SceneRenderer {
  getReport?: () => RenderReport;
  getRenderInfo?: () => RendererInfo;
}

const percentile = (values: readonly number[], fraction: number) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)];
};

/** Owns the only render rAF. Vision publishes snapshots; it never calls renderer.render. */
export class IndependentRenderLoop {
  private readonly renderer: RendererTelemetrySource;
  private readonly canvas: HTMLCanvasElement;
  private readonly targetFps: number;
  private readonly getViewport: () => ViewportSize;
  private latest: SceneSnapshot | null = null;
  private raf = 0;
  private running = false;
  private lastRafMs = 0;
  private lastRenderMs = -Infinity;
  private renderCount = 0;
  private readonly intervals: number[] = [];
  private droppedFrames = 0;
  private lastTelemetry: RenderTelemetry | null = null;

  constructor(renderer: SceneRenderer, canvas: HTMLCanvasElement, getViewport: () => ViewportSize, targetFps = 30) {
    if (!Number.isFinite(targetFps) || targetFps <= 0) throw new RangeError('Invalid render target FPS');
    this.renderer = renderer as RendererTelemetrySource;
    this.canvas = canvas;
    this.getViewport = getViewport;
    this.targetFps = targetFps;
  }

  publish(snapshot: SceneSnapshot) { this.latest = snapshot; }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastRafMs = 0;
    this.raf = requestAnimationFrame(this.tick);
  }

  private tick = (nowMs: number) => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.tick);
    if (this.lastRafMs) {
      const interval = nowMs - this.lastRafMs;
      this.intervals.push(interval);
      if (this.intervals.length > 4096) this.intervals.shift();
    }
    this.lastRafMs = nowMs;
    const budget = 1000 / this.targetFps;
    if (nowMs - this.lastRenderMs < budget) return;
    if (this.lastRenderMs > 0 && nowMs - this.lastRenderMs > budget * 1.5) {
      this.droppedFrames += Math.max(0, Math.round((nowMs - this.lastRenderMs) / budget) - 1);
    }
    const snapshot = this.latest;
    if (!snapshot) return;
    const viewport = this.getViewport();
    this.renderer.resize(viewport);
    this.renderer.render({ ...snapshot, nowMs, deltaSeconds: Math.min(.1, Math.max(0, (nowMs - (this.lastRenderMs > 0 ? this.lastRenderMs : nowMs)) / 1000)) });
    this.lastRenderMs = nowMs;
    this.renderCount++;
    this.lastTelemetry = this.makeTelemetry();
  };

  private makeTelemetry(): RenderTelemetry {
    const report = this.renderer.getReport?.() ?? {
      frames: this.renderCount, elapsedSeconds: 0, renderFps: 0, meanFrameMs: 0, p50FrameMs: 0, p95FrameMs: 0,
      activeAvatars: this.latest?.tracking.people.length ?? 0, peakAvatars: this.latest?.tracking.people.length ?? 0, jsHeapUsedMb: null,
    };
    const info = this.renderer.getRenderInfo?.() ?? { calls: 0, triangles: 0, canvasWidth: this.canvas.width, canvasHeight: this.canvas.height };
    const memoryMeasured = report.jsHeapUsedMb !== null;
    return {
      ...report,
      rafIntervalP50Ms: percentile(this.intervals, .5),
      rafIntervalP95Ms: percentile(this.intervals, .95),
      droppedFramesEstimated: this.droppedFrames,
      droppedFrameEstimateBasis: 'raf-interval-over-budget',
      sourceWidth: this.latest?.tracking.sourceSize.width ?? null,
      sourceHeight: this.latest?.tracking.sourceSize.height ?? null,
      canvasCssWidth: this.canvas.clientWidth,
      canvasCssHeight: this.canvas.clientHeight,
      canvasPixelWidth: info.canvasWidth,
      canvasPixelHeight: info.canvasHeight,
      drawCallsMeasured: info.calls,
      trianglesMeasured: info.triangles,
      memoryMeasured,
      renderFpsBasis: 'render-calls-over-raf-time',
    };
  }

  report(): RenderTelemetry | null { return this.lastTelemetry; }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.latest = null;
  }
}
