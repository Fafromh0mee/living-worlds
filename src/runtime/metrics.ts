import type { DetectionFrame } from '../shared/contracts.ts';
import type { TrackEvent } from '../modules/tracking/index.ts';

export interface VisionReport {
  measuredFrames: number; warmupFrames: number; elapsedSeconds: number;
  detectionFps: number; debugFps: number;
  meanInferenceMs: number; p50InferenceMs: number; p95InferenceMs: number;
  p95CaptureToResultMs: number; percentileWindowFrames: number;
  minFaces: number; maxFaces: number; meanFaces: number;
  expectedFaces: number | null; framesAtExpectedCount: number | null;
  skippedBusyTicks: number; lifecycle: Record<TrackEvent['type'], number>;
}
const quantile = (values: readonly number[], fraction: number) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)];
};

/** Aggregate numbers only. The bounded percentile window never retains faces/images/IDs. */
export class VisionMetrics {
  private count = 0;
  private measured = 0;
  private start = 0;
  private last = 0;
  private inferenceTotal = 0;
  private faceTotal = 0;
  private minFaces = Infinity;
  private maxFaces = 0;
  private exactCount = 0;
  private inference: number[] = [];
  private latency: number[] = [];
  private lifecycle = { spawn: 0, lost: 0, reacquired: 0, despawn: 0 };
  private readonly warmup: number;
  private readonly expectedFaces: number | null;
  constructor(warmup = 5, expectedFaces: number | null = null) {
    if (!Number.isInteger(warmup) || warmup < 0 || (expectedFaces !== null && (!Number.isInteger(expectedFaces) || expectedFaces < 0))) throw new RangeError('Invalid metric settings');
    this.warmup = warmup; this.expectedFaces = expectedFaces;
  }
  event(event: TrackEvent) { this.lifecycle[event.type]++; }
  record(frame: DetectionFrame, nowMs: number) {
    this.count++;
    if (this.count <= this.warmup) return;
    if (!this.measured) this.start = frame.capturedAtMs;
    this.measured++; this.last = nowMs;
    this.inferenceTotal += frame.inferenceMs;
    this.faceTotal += frame.faces.length;
    this.minFaces = Math.min(this.minFaces, frame.faces.length);
    this.maxFaces = Math.max(this.maxFaces, frame.faces.length);
    if (frame.faces.length === this.expectedFaces) this.exactCount++;
    const slot = (this.measured - 1) % 4096;
    this.inference[slot] = frame.inferenceMs;
    this.latency[slot] = Math.max(0, nowMs - frame.capturedAtMs);
  }
  report(debugFps = 0, skippedBusyTicks = 0): VisionReport {
    const seconds = this.measured ? Math.max(.001, (this.last - this.start) / 1000) : 0;
    return {
      measuredFrames: this.measured, warmupFrames: Math.min(this.warmup, this.count), elapsedSeconds: seconds,
      detectionFps: seconds ? this.measured / seconds : 0, debugFps,
      meanInferenceMs: this.measured ? this.inferenceTotal / this.measured : 0,
      p50InferenceMs: quantile(this.inference, .5), p95InferenceMs: quantile(this.inference, .95),
      p95CaptureToResultMs: quantile(this.latency, .95), percentileWindowFrames: this.inference.length,
      minFaces: this.measured ? this.minFaces : 0, maxFaces: this.maxFaces,
      meanFaces: this.measured ? this.faceTotal / this.measured : 0,
      expectedFaces: this.expectedFaces, framesAtExpectedCount: this.expectedFaces === null || !this.measured ? null : this.exactCount / this.measured,
      skippedBusyTicks, lifecycle: { ...this.lifecycle },
    };
  }
  get completedFrames() { return this.count; }
}
