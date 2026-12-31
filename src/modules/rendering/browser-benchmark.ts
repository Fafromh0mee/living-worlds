import type { SceneSnapshot, TrackedPerson, TrackingFrame } from '../../shared/contracts.ts';
import { IndependentRenderLoop } from '../../runtime/render-loop.ts';
import { createRenderer } from './index.ts';

export interface BrowserBenchmarkRow { count: number; renderFps: number; rafIntervalP50Ms: number; rafIntervalP95Ms: number; cpuP95Ms: number; droppedFramesEstimated: number; drawCalls: number; triangles: number; canvasWidth: number; canvasHeight: number }

const frame = (count: number): TrackingFrame => ({ frameId: 1, capturedAtMs: performance.now(), coordinateSpace: 'mirrored-normalized', sourceSize: { width: 1280, height: 720 }, people: Array.from({ length: count }, (_, index): TrackedPerson => ({ id: `track-${index}` as `track-${number}`, face: { x: index / Math.max(1, count), y: .2, width: .08, height: .2 }, center: { x: (index + .5) / count, y: .3 }, confidence: .9, state: 'visible', firstSeenAtMs: 0, lastSeenAtMs: performance.now() })) });

export async function runWebGLPlaceholderBenchmark(canvas: HTMLCanvasElement, counts = [1, 5, 10, 20, 30, 50], durationMs = 1500): Promise<BrowserBenchmarkRow[]> {
  const rows: BrowserBenchmarkRow[] = [];
  for (const count of counts) {
    const abort = new AbortController();
    const viewport = () => ({ width: Math.max(1, canvas.clientWidth), height: Math.max(1, canvas.clientHeight), pixelRatio: 1 });
    const renderer = await createRenderer({ canvas, viewport: viewport(), characterUrl: '', signal: abort.signal });
    const loop = new IndependentRenderLoop(renderer, canvas, viewport, 60);
    loop.publish({ nowMs: performance.now(), deltaSeconds: 0, tracking: frame(count), world: { id: 'living-garden', dayPhase: .5 }, companions: [] } satisfies SceneSnapshot);
    loop.start();
    await new Promise<void>((resolve) => window.setTimeout(resolve, durationMs));
    const report = loop.report(); loop.stop(); renderer.dispose(); abort.abort();
    if (report) rows.push({ count, renderFps: report.renderFps, rafIntervalP50Ms: report.rafIntervalP50Ms, rafIntervalP95Ms: report.rafIntervalP95Ms, cpuP95Ms: report.p95FrameMs, droppedFramesEstimated: report.droppedFramesEstimated, drawCalls: report.drawCallsMeasured, triangles: report.trianglesMeasured, canvasWidth: report.canvasPixelWidth, canvasHeight: report.canvasPixelHeight });
  }
  return rows;
}
