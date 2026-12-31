import type { CameraSource, CameraFrame, DetectionFrame, FaceDetector, FrameSize, Tracker, TrackingFrame } from '../shared/contracts.ts';
import { LatestFrameScheduler } from './latest-frame.ts';
import { VisionMetrics } from './metrics.ts';
import type { VisionReport } from './metrics.ts';

export interface VisionSessionOptions {
  source: CameraSource;
  detector: FaceDetector;
  tracker: Tracker;
  metrics: VisionMetrics;
  detectionFps: number;
  debugFps: number;
  frameLimit?: number;
  ended?: () => boolean;
  onSourceSize: (size: FrameSize) => void;
  onCapture: (frame: CameraFrame) => void;
  onDetection: (frame: DetectionFrame) => void;
  onPaint: (tracking: TrackingFrame) => void;
  onStats: (report: VisionReport) => void;
  onComplete: () => void;
  onError: (error: unknown) => void;
}

/** Core-only vision runtime. No renderer/world imports, no retained pixel queue. */
export class VisionSession {
  private readonly options: VisionSessionOptions;
  private readonly abort = new AbortController();
  private readonly scheduler: LatestFrameScheduler;
  private raf = 0;
  private started = false;
  private lastPaint = -Infinity;
  private lastStats = 0;
  private fpsWindow = 0;
  private paints = 0;
  private debugFps = 0;
  private stopping: Promise<void> | null = null;
  constructor(options: VisionSessionOptions) {
    if (!Number.isFinite(options.debugFps) || options.debugFps <= 0) throw new RangeError('Invalid debug cadence');
    this.options = options;
    this.scheduler = new LatestFrameScheduler(options.detectionFps);
  }
  async start() {
    if (this.started || this.abort.signal.aborted) throw new Error('Session cannot be restarted');
    this.started = true;
    const { source, detector } = this.options;
    try {
      await detector.initialize(this.abort.signal);
      this.abort.signal.throwIfAborted();
      const size = await source.start(this.abort.signal);
      this.abort.signal.throwIfAborted();
      this.options.onSourceSize(size);
      this.fpsWindow = this.lastStats = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    } catch (error) { void this.stop(); throw error; }
  }
  private tick = (nowMs: number) => {
    if (this.abort.signal.aborted) return;
    this.raf = requestAnimationFrame(this.tick);
    try {
      const snapshot = this.options.tracker.advance(nowMs);
      if (nowMs - this.lastPaint >= 1000 / this.options.debugFps) {
        const interval = 1000 / this.options.debugFps;
        this.lastPaint = Number.isFinite(this.lastPaint) ? nowMs - ((nowMs - this.lastPaint) % interval) : nowMs;
        this.options.onPaint(snapshot); this.paints++;
      }
      if (nowMs - this.fpsWindow >= 1000) {
        this.debugFps = this.paints * 1000 / (nowMs - this.fpsWindow);
        this.paints = 0; this.fpsWindow = nowMs;
      }
      if (nowMs - this.lastStats >= 250) {
        this.options.onStats(this.report()); this.lastStats = nowMs;
      }
      const done = this.options.frameLimit !== undefined && this.options.metrics.completedFrames >= this.options.frameLimit;
      if (!this.scheduler.inFlight && (done || this.options.ended?.())) {
        this.options.onComplete(); return;
      }
      if (!done) this.scheduler.tick(nowMs, this.processFrame);
    } catch (error) { this.options.onError(error); void this.stop(); }
  };
  private processFrame = async () => {
    let frame: CameraFrame | null = null;
    try {
      frame = await this.options.source.capture();
      if (!frame || this.abort.signal.aborted) return;
      const result = await this.options.detector.detect(frame, this.abort.signal);
      if (this.abort.signal.aborted) return;
      // Only one request can be active. Tracker still rejects stale/invalid results.
      this.options.onCapture(frame);
      this.options.tracker.update(result);
      this.options.onDetection(result);
      this.options.metrics.record(result, performance.now());
    } catch (error) {
      if (!this.abort.signal.aborted) { this.options.onError(error); void this.stop(); }
    } finally { frame?.bitmap.close(); }
  };
  report() { return this.options.metrics.report(this.debugFps, this.scheduler.skippedBusyTicks); }
  stop(): Promise<void> {
    if (this.stopping) return this.stopping;
    this.abort.abort(); this.scheduler.stop(); cancelAnimationFrame(this.raf);
    this.options.source.stop();
    this.options.tracker.reset();
    this.stopping = (async () => {
      await this.options.detector.dispose();
      await this.scheduler.drain();
    })();
    return this.stopping;
  }
}
