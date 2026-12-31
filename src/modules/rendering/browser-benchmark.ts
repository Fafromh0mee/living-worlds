import type { SceneSnapshot, TrackedPerson, TrackingFrame } from '../../shared/contracts.ts';
import { IndependentRenderLoop } from '../../runtime/render-loop.ts';
import { createRenderer } from './index.ts';
import { CHARACTER_MANIFEST, MIXED_CHARACTER_ID } from './character-manifest.ts';
import { AdaptiveCompanionController } from '../companions/index.ts';

export interface BrowserBenchmarkOptions {
  readonly counts?: readonly number[]; readonly warmupMs?: number; readonly measureMs?: number; readonly dpr?: number;
  readonly shadows?: boolean; readonly targetFps?: 30 | 60 | 'uncapped'; readonly characterId?: string;
  readonly environment?: boolean; readonly vegetation?: boolean; readonly particles?: boolean; readonly wind?: boolean; readonly quality?: 'low' | 'medium' | 'high'; readonly manualTimeMinutes?: number | null; readonly animationMode?: 'idle' | 'walk'; readonly previewClip?: string;
  readonly stageWidth?: number; readonly stageHeight?: number;
  readonly npcEnabled?: boolean;
}
export interface BrowserBenchmarkRow {
  count: number; characterId: string; animationMode: 'idle' | 'walk'; environmentEnabled: boolean; vegetation: boolean; particles: boolean; wind: boolean; quality: 'low' | 'medium' | 'high'; shadows: boolean; dpr: number; targetFps: 30 | 60 | 'uncapped'; warmupMs: number; measureMs: number;
  renderFps: number; rafFps: number; rafIntervalP50Ms: number; rafIntervalP95Ms: number; rafIntervalP99Ms: number;
  cpuP50Ms: number; cpuP95Ms: number; drawCalls: number; triangles: number; geometries: number; textures: number;
  canvasWidth: number; canvasHeight: number; webglVendor: string; webglRenderer: string; memoryMeasured: boolean; jsHeapUsedMb: number | null;
}

const makeFrame = (count: number, phase: number, animationMode: 'idle' | 'walk'): TrackingFrame => ({ frameId: Math.floor(phase * 100000), capturedAtMs: performance.now(), coordinateSpace: 'mirrored-normalized', sourceSize: { width: 1280, height: 720 }, people: Array.from({ length: count }, (_, index): TrackedPerson => { const base = count ? (index + .5) / count : .5; const x = animationMode === 'walk' ? ((base + phase * .08) % 1) : base; return { id: `track-${index}` as `track-${number}`, face: { x: Math.max(0, x - .04), y: .2, width: .08, height: .2 }, center: { x, y: .3 }, confidence: .9, state: 'visible', firstSeenAtMs: 0, lastSeenAtMs: performance.now() }; }) });

export async function runWebGLPlaceholderBenchmark(canvas: HTMLCanvasElement, options: BrowserBenchmarkOptions = {}): Promise<BrowserBenchmarkRow[]> {
  const counts = options.counts ?? [0, 1, 5, 6, 10, 20, 30, 50];
  const warmupMs = options.warmupMs ?? 5_000; const measureMs = options.measureMs ?? 30_000;
  const dpr = options.dpr ?? 1; const shadows = options.shadows !== false; const targetFps = options.targetFps ?? 30;
  const stageWidth = options.stageWidth ?? 1920; const stageHeight = options.stageHeight ?? 1080;
  const characterId = options.characterId ?? CHARACTER_MANIFEST.defaultCharacterId; const animationMode = options.animationMode ?? 'idle'; const rows: BrowserBenchmarkRow[] = [];
  for (const count of counts) {
    const abort = new AbortController();
    const viewport = () => ({ width: stageWidth, height: stageHeight, pixelRatio: dpr });
    const renderer = await createRenderer({ canvas, viewport: viewport(), characterUrl: '', characterId: characterId === MIXED_CHARACTER_ID ? MIXED_CHARACTER_ID : characterId, previewClip: options.previewClip, shadows, environment: { enabled: options.environment !== false, vegetation: options.vegetation !== false, particles: options.particles !== false, wind: options.wind !== false, quality: options.quality ?? 'medium', manualTimeMinutes: options.manualTimeMinutes ?? null }, signal: abort.signal });
    const loop = new IndependentRenderLoop(renderer, canvas, viewport, targetFps);
    const companions = new AdaptiveCompanionController({ enabled: options.npcEnabled === true });
    const initialTracking = makeFrame(count, 0, animationMode);
    loop.publish({ nowMs: performance.now(), deltaSeconds: 0, tracking: initialTracking, world: { id: 'living-garden', dayPhase: .5 }, companions: companions.update(initialTracking, { id: 'living-garden', dayPhase: .5 }, 0) } satisfies SceneSnapshot);
    const started = performance.now(); const publish = window.setInterval(() => { const phase = (performance.now() - started) / 1000; const tracking = makeFrame(count, phase, animationMode); loop.publish({ nowMs: performance.now(), deltaSeconds: .1, tracking, world: { id: 'living-garden', dayPhase: .5 }, companions: companions.update(tracking, { id: 'living-garden', dayPhase: .5 }, .1) } satisfies SceneSnapshot); }, 100);
    loop.start(); await new Promise<void>((resolve) => window.setTimeout(resolve, warmupMs)); loop.resetTelemetry();
    await new Promise<void>((resolve) => window.setTimeout(resolve, measureMs));
    const report = loop.report(); window.clearInterval(publish); loop.stop(); renderer.dispose(); abort.abort();
    if (report) rows.push({ count, characterId, animationMode, environmentEnabled: options.environment !== false, vegetation: options.vegetation !== false, particles: options.particles !== false, wind: options.wind !== false, quality: options.quality ?? 'medium', shadows, dpr, targetFps, warmupMs, measureMs, renderFps: report.renderFps, rafFps: report.rafFps,
      rafIntervalP50Ms: report.rafIntervalP50Ms, rafIntervalP95Ms: report.rafIntervalP95Ms, rafIntervalP99Ms: report.rafIntervalP99Ms,
      cpuP50Ms: report.p50FrameMs, cpuP95Ms: report.p95FrameMs, drawCalls: report.drawCallsMeasured, triangles: report.trianglesMeasured,
      geometries: report.geometriesMeasured, textures: report.texturesMeasured, canvasWidth: report.canvasPixelWidth, canvasHeight: report.canvasPixelHeight,
      webglVendor: report.webglVendor, webglRenderer: report.webglRenderer, memoryMeasured: report.memoryMeasured, jsHeapUsedMb: report.jsHeapUsedMb });
  }
  return rows;
}
