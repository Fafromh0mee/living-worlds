'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { KIOSK_CONFIG } from '../config/kiosk';
import { FileVideoSource, ImageFrameSource, WebcamSource } from '../modules/camera';
import { WorkerFaceDetector } from '../modules/detection';
import { SpatialTracker } from '../modules/tracking';
import type { CameraSource } from '../shared/contracts';
import { VisionMetrics } from '../runtime/metrics';
import type { VisionReport } from '../runtime/metrics';
import { VisionSession } from '../runtime/vision-session';
import { VisionDebugSurface } from './vision-debug-surface';
import { createRenderer } from '../modules/rendering';
import type { RenderTelemetry } from '../runtime/render-loop';
import type { SceneRenderer, SceneSnapshot } from '../shared/contracts';
import { IndependentRenderLoop } from '../runtime/render-loop';
import { runWebGLPlaceholderBenchmark, type BrowserBenchmarkOptions } from '../modules/rendering/browser-benchmark';
import { AdaptiveCompanionController } from '../modules/companions';
import { DEFAULT_OPERATOR_SETTINGS, readOperatorSettings } from '../config/operator';
import { createOperatorId, openOperatorSync } from '../runtime/operator-sync';

declare global { interface Window { __livingWorldsRunWebglBenchmark?: (options?: BrowserBenchmarkOptions) => Promise<unknown> } }

interface RunConfiguration { requestedCameraResolution: string; sourceSize: { width: number; height: number } | null; detectionFps: number; capacity: number; threshold: number }
interface RunResult { report: VisionReport; renderReport: RenderTelemetry | null; completed: boolean; configuration: RunConfiguration }

export function KioskShell({ presentation = false }: { presentation?: boolean }) {
  const initialSettings = presentation ? readOperatorSettings() : DEFAULT_OPERATOR_SETTINGS;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderCanvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const surface = useRef<VisionDebugSurface | null>(null);
  const rendererRef = useRef<SceneRenderer | null>(null);
  const rendererAbortRef = useRef<AbortController | null>(null);
  const sessionRef = useRef<VisionSession | null>(null);
  const renderLoopRef = useRef<IndependentRenderLoop | null>(null);
  const companionRef = useRef<AdaptiveCompanionController | null>(null);
  const operatorSyncRef = useRef<ReturnType<typeof openOperatorSync> | null>(null);
  const previewRef = useRef({ fps: 0 as 0 | 5 | 10 | 15, width: 640, height: 360, lastCapture: 0, sequence: 0, inFlight: false });
  const settleRef = useRef<((result: RunResult) => void) | null>(null);
  const generation = useRef(0);
  const configurationRef = useRef<RunConfiguration | null>(null);
  const lastResultRef = useRef<RunResult | null>(null);
  const countsRef = useRef({ detected: 0, visible: 0, coasting: 0 });
  const mounted = useRef(true);
  const [resolution, setResolution] = useState(initialSettings.cameraResolution);
  const [detectionFps, setDetectionFps] = useState<number>(initialSettings.detectionFps);
  const [capacity, setCapacity] = useState<number>(initialSettings.capacity);
  const [threshold, setThreshold] = useState<number>(initialSettings.confidence);
  const [renderDpr, setRenderDpr] = useState<number>(initialSettings.dpr);
  const [videoBackground, setVideoBackground] = useState(initialSettings.background === 'video');
  const [characterScale] = useState(initialSettings.characterScale);
  const [npcEnabled] = useState(initialSettings.npcEnabled);
  const [manualTimeMinutes, setManualTimeMinutes] = useState<number | null>(initialSettings.manualTimeMinutes);
  const [expected, setExpected] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [status, setStatus] = useState<'idle' | 'starting' | 'running'>('idle');
  const [batch, setBatch] = useState(false);
  const [message, setMessage] = useState('Ready. Start the webcam or choose local benchmark media.');
  const [report, setReport] = useState<VisionReport | null>(null);
  const [renderReport, setRenderReport] = useState<RenderTelemetry | null>(null);
  const [results, setResults] = useState<(RunResult & { source: string })[]>([]);
  const [counts, setCounts] = useState({ detected: 0, visible: 0, coasting: 0 });
  const busy = status !== 'idle' || batch;

  const publishPreview = useCallback(() => {
    const config = previewRef.current; const sync = operatorSyncRef.current; const canvas = renderCanvasRef.current; if (!sync || !canvas || !config.fps || config.inFlight) return;
    const now = performance.now(); if (now - config.lastCapture < 1000 / config.fps) return;
    config.lastCapture = now; config.inFlight = true;
    const composite = document.createElement('canvas'); composite.width = config.width; composite.height = config.height; const context = composite.getContext('2d');
    if (!context) { config.inFlight = false; return; }
    const video = videoRef.current; if (video && video.readyState >= 2 && video.videoWidth) context.drawImage(video, 0, 0, config.width, config.height); else { context.fillStyle = '#152a30'; context.fillRect(0, 0, config.width, config.height); }
    context.drawImage(canvas, 0, 0, config.width, config.height);
    composite.toBlob((blob) => { config.inFlight = false; if (!blob || !config.fps || !operatorSyncRef.current) return; config.sequence++; operatorSyncRef.current.send({ type: 'preview-frame', id: createOperatorId('experience-preview'), at: Date.now(), sequence: config.sequence, timestamp: performance.now(), width: config.width, height: config.height, blob }); }, 'image/webp', .72);
  }, []);

  const finish = useCallback(async (session: VisionSession, completed: boolean, text: string) => {
    if (sessionRef.current !== session) return;
    sessionRef.current = null;
    const settle = settleRef.current; settleRef.current = null;
    const renderResult = renderLoopRef.current?.report() ?? null;
    renderLoopRef.current?.stop(); renderLoopRef.current = null;
    await session.stop();
    companionRef.current?.reset(); companionRef.current = null;
    rendererAbortRef.current?.abort();
    rendererRef.current?.dispose();
    rendererRef.current = null;
    rendererAbortRef.current = null;
    const result = session.report();
    surface.current?.clear();
    countsRef.current = { detected: 0, visible: 0, coasting: 0 };
    if (mounted.current) {
      setReport(result); setCounts(countsRef.current); setStatus('idle'); setMessage(text);
    }
    const runResult = { report: result, renderReport: renderResult, completed, configuration: configurationRef.current! };
    lastResultRef.current = runResult;
    settle?.(runResult);
  }, []);

  useEffect(() => {
    mounted.current = true;
    const canvas = canvasRef.current!;
    const renderCanvas = renderCanvasRef.current!;
    const sync = presentation ? openOperatorSync((message) => {
      if (message.type === 'preview-subscribe') { previewRef.current.fps = message.fps; previewRef.current.width = message.width; previewRef.current.height = message.height; }
      if (message.type === 'preview-unsubscribe') previewRef.current.fps = 0;
      if (message.type === 'settings') {
        const next = message.settings;
        setResolution(next.cameraResolution); setDetectionFps(next.detectionFps); setCapacity(next.capacity); setThreshold(next.confidence); setRenderDpr(next.dpr); setVideoBackground(next.background === 'video'); setManualTimeMinutes(next.manualTimeMinutes);
        const liveRenderer = rendererRef.current as SceneRenderer & { applyOperatorSettings?: (settings: typeof next) => void };
        liveRenderer.applyOperatorSettings?.(next);
        sync?.send({ type: 'ack', id: createOperatorId('experience'), at: Date.now(), requestId: message.id, status: 'applied' });
      } else if (message.type === 'command') {
        const active = sessionRef.current;
        if (active) void finish(active, false, message.command === 'restart' ? 'Restart requested by operator.' : 'Reset requested by operator.');
        sync?.send({ type: 'ack', id: createOperatorId('experience'), at: Date.now(), requestId: message.id, status: 'applied' });
      }
    }) : null;
    operatorSyncRef.current = sync;
    const telemetryTimer = presentation ? window.setInterval(() => {
      sync?.send({ type: 'telemetry', id: createOperatorId('experience'), at: Date.now(), telemetry: { camera: status, activeVisitors: countsRef.current.visible, inferenceFps: report?.detectionFps ?? 0, inferenceP95Ms: report?.p95InferenceMs ?? 0, renderFps: renderReport?.renderFps ?? 0, npcCount: 0, memory: renderReport?.jsHeapUsedMb ?? null } });
    }, 500) : null;
    surface.current = new VisionDebugSurface(canvas);
    canvas.dataset.visionReady = 'true';
    const contextLost = (event: Event) => { event.preventDefault(); const active = sessionRef.current; if (active) void finish(active, false, 'WebGL context lost. Restart the experience.'); else setMessage('WebGL context lost. Restart the experience.'); };
    renderCanvas.addEventListener('webglcontextlost', contextLost, { passive: false });
    window.__livingWorldsRunWebglBenchmark = (options) => renderCanvasRef.current ? runWebGLPlaceholderBenchmark(renderCanvasRef.current, options) : Promise.reject(new Error('Renderer canvas unavailable'));
    const stopForVisibility = () => {
      if (document.visibilityState === 'hidden') {
        generation.current++;
        const active = sessionRef.current;
        if (active) void finish(active, false, 'Paused while hidden. Start again to resume.');
      }
    };
    const invalidate = () => { generation.current++; };
    const pagehide = () => {
      invalidate();
      const active = sessionRef.current;
      if (active) void finish(active, false, 'Page closed or suspended. Start again to resume.');
      surface.current?.clear();
    };
    document.addEventListener('visibilitychange', stopForVisibility);
    window.addEventListener('pagehide', pagehide);
    return () => {
      mounted.current = false; invalidate();
      delete canvas.dataset.visionReady;
      delete window.__livingWorldsRunWebglBenchmark;
      document.removeEventListener('visibilitychange', stopForVisibility);
      window.removeEventListener('pagehide', pagehide);
      renderCanvas.removeEventListener('webglcontextlost', contextLost);
      if (telemetryTimer) window.clearInterval(telemetryTimer);
      sync?.close();
      operatorSyncRef.current = null; previewRef.current.fps = 0;
      const active = sessionRef.current;
      if (active) void finish(active, false, 'Stopped');
      surface.current?.clear(); surface.current = null;
    };
  // The experience owns one channel for its entire mounted lifetime.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finish]);

  function run(source: CameraSource, label: string, frameLimit?: number): Promise<RunResult> {
    const configuration: RunConfiguration = { requestedCameraResolution: resolution, sourceSize: null, detectionFps, capacity, threshold };
    configurationRef.current = configuration; lastResultRef.current = null;
    setStatus('starting'); setMessage(`Loading local YuNet model for ${label}…`);
    setReport(null); countsRef.current = { detected: 0, visible: 0, coasting: 0 }; setCounts(countsRef.current);
    setRenderReport(null);
    return new Promise((resolve) => {
      const metrics = new VisionMetrics(5, expected === '' ? null : Number(expected));
      const tracker = new SpatialTracker({ maxPeople: capacity, coastMs: KIOSK_CONFIG.trackCoastMs,
        onLifecycle: (event) => metrics.event(event) });
      const detector = new WorkerFaceDetector({ modelUrl: KIOSK_CONFIG.detectorModelUrl,
        runtimeBaseUrl: new URL(KIOSK_CONFIG.ortAssetBaseUrl, window.location.href).href, scoreThreshold: threshold });
      const rendererAbort = new AbortController();
      companionRef.current = new AdaptiveCompanionController({ enabled: npcEnabled });
      rendererAbortRef.current = rendererAbort;
      const session = new VisionSession({ source, detector, tracker, metrics,
        detectionFps, debugFps: KIOSK_CONFIG.targetRenderFps, frameLimit,
        ended: source instanceof FileVideoSource ? () => source.ended : undefined,
        onSourceSize: (size) => {
          if (sessionRef.current === session) {
            configuration.sourceSize = { ...size };
            setStatus('running'); setMessage(`${label} · actual source ${size.width}×${size.height} · mirrored debug view`);
          }
        },
        onCapture: (frame) => surface.current?.capture(frame),
        onDetection: (frame) => { surface.current?.setDetections(frame); countsRef.current.detected = frame.faces.length; },
        onPaint: (frame) => {
          surface.current?.paint(frame);
          countsRef.current.visible = frame.people.filter((p) => p.state === 'visible').length;
          countsRef.current.coasting = frame.people.length - countsRef.current.visible;
          const snapshot: SceneSnapshot = {
              nowMs: performance.now(), deltaSeconds: 0,
              tracking: frame,
              world: { id: 'living-garden', dayPhase: (Date.now() % 86_400_000) / 86_400_000 },
              companions: companionRef.current?.update(frame, { id: 'living-garden', dayPhase: (Date.now() % 86_400_000) / 86_400_000 }, 1 / KIOSK_CONFIG.targetRenderFps) ?? [],
            };
          renderLoopRef.current?.publish(snapshot);
        },
        onStats: (stats) => { if (sessionRef.current === session) { setReport(stats); setCounts({ ...countsRef.current }); setRenderReport(renderLoopRef.current?.report() ?? null); } },
        onComplete: () => { void finish(session, true, `${label} complete. Only aggregate metrics remain.`); },
        onError: (error) => { void finish(session, false, error instanceof Error ? error.message : 'Vision failed'); },
      });
      sessionRef.current = session; settleRef.current = resolve;
      void (async () => {
        try {
          const canvas = renderCanvasRef.current;
          if (!canvas) throw new Error('Renderer canvas is unavailable');
          const viewport = () => ({ width: Math.max(1, canvas.clientWidth), height: Math.max(1, canvas.clientHeight), pixelRatio: Math.min(renderDpr, KIOSK_CONFIG.maxPixelRatio) });
          rendererRef.current = await createRenderer({ canvas, viewport: viewport(), characterUrl: KIOSK_CONFIG.characterUrl, characterScale, videoBackground, shadows: initialSettings.shadows, onFrameRendered: publishPreview, environment: { enabled: !videoBackground, vegetation: initialSettings.vegetation, particles: initialSettings.particles, wind: initialSettings.wind, quality: initialSettings.graphics, manualTimeMinutes }, signal: rendererAbort.signal });
          renderLoopRef.current = new IndependentRenderLoop(rendererRef.current, canvas, viewport, KIOSK_CONFIG.targetRenderFps);
          renderLoopRef.current.start();
          await session.start();
        } catch (error) { await finish(session, false, error instanceof Error ? `${error.name}: ${error.message}` : 'Could not start vision'); }
      })();
    });
  }

  async function startCamera() {
    if (sessionRef.current || batch) return;
    generation.current++; setResults([]);
    const [width, height] = resolution.split('x').map(Number);
    await run(new WebcamSource({ width, height, frameRate: 30, deviceId: initialSettings.deviceId || undefined }), 'Webcam');
  }
  async function startLocalInput(file: File) {
    if (sessionRef.current || batch) return;
    if (file.type.startsWith('image/')) await run(new ImageFrameSource(file), 'Local image', 35);
    else if (file.type.startsWith('video/')) await run(new FileVideoSource(file), 'Local video');
    else setMessage('Choose a browser-decodable image or video.');
  }
  async function benchmark() {
    if (!files.length || sessionRef.current || batch) return;
    const token = ++generation.current;
    setBatch(true); setResults([]);
    try {
      for (let i = 0; i < files.length; i++) {
        if (token !== generation.current) break;
        const file = files[i];
        const isImage = file.type.startsWith('image/');
        if (!isImage && !file.type.startsWith('video/')) throw new Error('Choose browser-decodable images or videos');
        const label = `${isImage ? 'Image' : 'Video'} ${i + 1}`;
        const result = await run(isImage ? new ImageFrameSource(file) : new FileVideoSource(file), label, isImage ? 35 : undefined);
        if (!mounted.current) break;
        setResults((previous) => [...previous, { source: label, ...result }]);
        if (!result.completed) break;
      }
    } catch (error) { if (mounted.current) setMessage(error instanceof Error ? error.message : 'Benchmark failed'); }
    finally { if (mounted.current) { setBatch(false); setFiles([]); } }
  }
  function stop() {
    generation.current++;
    const active = sessionRef.current;
    if (active) void finish(active, false, 'Stopped. Camera and transient frames released.');
  }
  function exportResults() {
    const data = { format: 'living-worlds-vision-v1', model: 'yunet-2023mar', ort: '1.31.1',
      results: results.length ? results : [{ source: 'Webcam', ...lastResultRef.current }] };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'vision-metrics.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  const valid = Number.isInteger(capacity) && capacity >= 1 && capacity <= 100
    && Number.isFinite(threshold) && threshold >= .1 && threshold <= 1
    && (expected === '' || (Number.isInteger(Number(expected)) && Number(expected) >= 0));

  if (presentation) return (
    <main className="experience" aria-label="Living Worlds experience">
      {videoBackground && <video ref={videoRef} className="experience-video-background" src={KIOSK_CONFIG.videoBackgroundUrl} muted loop autoPlay playsInline onError={() => setMessage('Background video unavailable; using interactive forest.')} />}
      <canvas ref={canvasRef} className="experience-hidden-vision" aria-hidden="true" />
      <canvas ref={renderCanvasRef} className="experience-canvas" aria-label="Living Worlds presentation stage" />
      {status === 'idle' && counts.visible === 0 && <div className="experience-invitation">Step into the enchanted forest</div>}
      {status === 'idle' && <div className="experience-launch"><button onClick={() => void startCamera()}>Start experience</button><label>Use local test input<input type="file" accept="image/*,video/*" onChange={(event) => { const selected = Array.from(event.target.files ?? []); setFiles(selected); event.target.value = ''; if (selected[0]) void startLocalInput(selected[0]); }} /></label><a href="/operator">Operator controls</a></div>}
      {status !== 'idle' && <div className="experience-status" role="status">{message}</div>}
    </main>
  );

  return (
    <main className="kiosk">
      <header>
        <p className="eyebrow">Living Worlds · Core Vision</p>
        <h1>Vision debug &amp; crowd benchmark</h1>
        <p>Local YuNet inference, temporary visitor tracks, and a mirrored diagnostic view.</p>
      </header>
      <fieldset className="vision-controls" disabled={busy}>
        <legend>Capture &amp; inference</legend>
        <label>Camera resolution<select value={resolution} onChange={(e) => setResolution(e.target.value as '640x480' | '1280x720' | '1920x1080')}>
          <option value="640x480">640 × 480</option><option value="1280x720">1280 × 720</option><option value="1920x1080">1920 × 1080</option>
        </select></label>
        <label>Detection target<select value={detectionFps} onChange={(e) => setDetectionFps(Number(e.target.value))}>
          <option value={10}>10 Hz</option><option value={15}>15 Hz</option><option value={30}>30 Hz</option><option value={60}>60 Hz</option>
        </select></label>
        <label>Track capacity<input type="number" min="1" max="100" value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} /></label>
        <label>Confidence<input type="number" min="0.1" max="1" step="0.05" value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} /></label>
        <label>Render DPR<input type="number" min="0.5" max="1.5" step="0.1" value={renderDpr} onChange={(e) => setRenderDpr(Number(e.target.value))} /></label>
        <label><input type="checkbox" checked={videoBackground} onChange={(e) => setVideoBackground(e.target.checked)} /> Local video background</label>
        <label>Expected faces (optional)<input type="number" min="0" value={expected} onChange={(e) => setExpected(e.target.value)} /></label>
      </fieldset>
      <div className="vision-actions">
        <button disabled={busy || !valid} onClick={() => void startCamera()}>Start webcam</button>
        <label className="file-choice">Local benchmark images / videos
          <input type="file" accept="image/*,video/*" multiple disabled={busy} onChange={(e) => { setFiles(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
        </label>
        <button disabled={busy || !valid || !files.length} onClick={() => void benchmark()}>Benchmark {files.length || ''} selected</button>
        <button disabled={!busy} onClick={stop}>Stop</button>
        <button disabled={busy || !report?.measuredFrames} onClick={exportResults}>Export aggregate metrics</button>
      </div>
      <p role="status" className="vision-status">{message}</p>
      <dl className="vision-metrics">
        <div><dt>Detected / visible / coasting</dt><dd>{counts.detected} / {counts.visible} / {counts.coasting}</dd></div>
        <div><dt>Debug / detection FPS</dt><dd>{(report?.debugFps ?? 0).toFixed(1)} / {(report?.detectionFps ?? 0).toFixed(1)}</dd></div>
        <div><dt>Processing mean / p95</dt><dd>{(report?.meanInferenceMs ?? 0).toFixed(1)} / {(report?.p95InferenceMs ?? 0).toFixed(1)} ms</dd></div>
        <div><dt>Capture-to-result p95</dt><dd>{(report?.p95CaptureToResultMs ?? 0).toFixed(1)} ms</dd></div>
        <div><dt>Render FPS / frame p95</dt><dd>{(renderReport?.renderFps ?? 0).toFixed(1)} / {(renderReport?.p95FrameMs ?? 0).toFixed(1)} ms</dd></div>
        <div><dt>rAF p50 / p95 · dropped est.</dt><dd>{(renderReport?.rafIntervalP50Ms ?? 0).toFixed(1)} / {(renderReport?.rafIntervalP95Ms ?? 0).toFixed(1)} ms · {renderReport?.droppedFramesEstimated ?? 0}</dd></div>
        <div><dt>Render / rAF FPS</dt><dd>{(renderReport?.renderFps ?? 0).toFixed(1)} / {(renderReport?.rafFps ?? 0).toFixed(1)}</dd></div>
        <div><dt>Active · draw calls · triangles</dt><dd>{renderReport?.activeAvatars ?? 0} · {renderReport?.drawCallsMeasured ?? 0} · {renderReport?.trianglesMeasured ?? 0}</dd></div>
        <div><dt>Canvas pixels</dt><dd>{renderReport ? `${renderReport.canvasPixelWidth}×${renderReport.canvasPixelHeight}` : 'n/a'}</dd></div>
        <div><dt>Render memory</dt><dd>{renderReport?.jsHeapUsedMb === null || renderReport?.jsHeapUsedMb === undefined ? 'n/a' : `${renderReport.jsHeapUsedMb.toFixed(1)} MB`}</dd></div>
        <div><dt>Avatar motion</dt><dd>{renderReport?.animationTelemetry.length ? renderReport.animationTelemetry.map((avatar) => `${avatar.id}: ${avatar.state}/${avatar.activeClip ?? 'none'} ${avatar.playbackSpeed.toFixed(2)}× · v ${avatar.smoothedVelocity.toFixed(2)} · ${avatar.transitions}`).join(' · ') : 'n/a'}</dd></div>
      </dl>
      <section className="stage vision-stage" aria-label="Mirrored vision diagnostic">
        <canvas ref={canvasRef} aria-label="Mirrored webcam or selected media with detection boxes and temporary track IDs" />
      </section>
      <section className="stage render-stage" aria-label="3D character rendering">
        {videoBackground && <video ref={videoRef} className="render-video-background" src={KIOSK_CONFIG.videoBackgroundUrl} muted loop autoPlay playsInline onError={() => { (rendererRef.current as SceneRenderer & { setVideoBackground?: (enabled: boolean) => void })?.setVideoBackground?.(false); setVideoBackground(false); setMessage('Local video background is missing; procedural environment restored.'); }} />}
        <canvas ref={renderCanvasRef} aria-label="Three.js character stage" />
        <span className="render-label">Three.js character preview · placeholder assets</span>
      </section>
      <p className="vision-legend">Blue dashed: detections · Green: smoothed visible tracks · Amber dashed: lost/coasting tracks</p>
      <p>Images: 5 warmup + 30 measured frames each. Videos: muted, real-time, sampled without a frame queue. A slow detector skips video frames.</p>
      {results.length > 0 && <div className="benchmark-results"><table>
        <caption>Local media results · no filenames, images, boxes, or track IDs retained</caption>
        <thead><tr><th>Source</th><th>Complete</th><th>Frames</th><th>Faces min–max</th><th>FPS</th><th>p95 ms</th><th>Expected count match</th></tr></thead>
        <tbody>{results.map((result, i) => <tr key={i}>
          <td>{result.source}</td><td>{result.completed ? 'Yes' : 'Stopped/error'}</td><td>{result.report.measuredFrames}</td>
          <td>{result.report.minFaces}–{result.report.maxFaces}</td><td>{result.report.detectionFps.toFixed(1)}</td>
          <td>{result.report.p95InferenceMs.toFixed(1)}</td><td>{result.report.framesAtExpectedCount === null ? '—' : `${(100 * result.report.framesAtExpectedCount).toFixed(1)}%`}</td>
        </tr>)}</tbody>
      </table></div>}
      <footer>Local processing · Ephemeral spatial IDs · No uploads or image storage · 3D renderer remains independent</footer>
    </main>
  );
}
