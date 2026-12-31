'use client';

import { useRef, useState } from 'react';
import { CHARACTER_MANIFEST, MIXED_CHARACTER_ID, MOMO_CLIP_NAMES } from '../modules/rendering/character-manifest';
import { runWebGLPlaceholderBenchmark, type BrowserBenchmarkRow } from '../modules/rendering/browser-benchmark';

const counts = [0, 1, 5, 6, 10, 20, 30, 50];
const download = (name: string, body: string, type: string) => { const url = URL.createObjectURL(new Blob([body], { type })); const link = document.createElement('a'); link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 0); };

export function BenchmarkShell() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [warmup, setWarmup] = useState(5000); const [duration, setDuration] = useState(30000); const [dpr, setDpr] = useState(1);
  const [fps, setFps] = useState<30 | 60 | 'uncapped'>(30); const [shadows, setShadows] = useState(true); const [characterId, setCharacterId] = useState(CHARACTER_MANIFEST.defaultCharacterId);
  const [npcEnabled, setNpcEnabled] = useState(false);
  const [environment, setEnvironment] = useState(true); const [vegetation, setVegetation] = useState(true); const [particles, setParticles] = useState(true); const [wind, setWind] = useState(true); const [quality, setQuality] = useState<'low' | 'medium' | 'high'>('medium'); const [manualTime, setManualTime] = useState<number | null>(null);
  const [stageSize, setStageSize] = useState<'1920x1080' | '1280x720'>('1920x1080');
  const [animationMode, setAnimationMode] = useState<'idle' | 'walk'>('idle');
  const [previewClip, setPreviewClip] = useState('Stand_and_Chat');
  const [running, setRunning] = useState(false); const [rows, setRows] = useState<BrowserBenchmarkRow[]>([]); const [message, setMessage] = useState('Ready. The sequence runs 0/1/5/6/10/20/30/50 avatars.');
  async function run() { const canvas = canvasRef.current; if (!canvas || running) return; const [stageWidth, stageHeight] = stageSize.split('x').map(Number); setRunning(true); setRows([]); setMessage('Running sequential warm-up and measurement…'); try { const result = await runWebGLPlaceholderBenchmark(canvas, { counts, warmupMs: warmup, measureMs: duration, dpr, shadows, targetFps: fps, characterId, environment, vegetation, particles, wind, quality, manualTimeMinutes: manualTime, stageWidth, stageHeight, animationMode, previewClip, npcEnabled }); setRows(result); setMessage(`Completed ${result.length} cases.`); } catch (error) { setMessage(error instanceof Error ? error.message : 'Benchmark failed'); } finally { setRunning(false); } }
  const exportJson = () => download('living-worlds-render-benchmark.json', JSON.stringify({ format: 'living-worlds-render-benchmark-v2', rows }, null, 2), 'application/json');
  const exportCsv = () => { if (!rows.length) return; const keys = Object.keys(rows[0]) as Array<keyof BrowserBenchmarkRow>; download('living-worlds-render-benchmark.csv', [keys.join(','), ...rows.map((row) => keys.map((key) => JSON.stringify(row[key])).join(','))].join('\n'), 'text/csv'); };
  return <main className="kiosk"><header><p className="eyebrow">Living Worlds · Renderer benchmark</p><h1>Production WebGL benchmark</h1><p>Manual Chrome test surface. Local renderer only; no uploads or external assets.</p></header>
    <fieldset disabled={running} className="vision-controls"><legend>Benchmark configuration</legend>
      <label>Warm-up (ms)<input type="number" min="0" value={warmup} onChange={(event) => setWarmup(Number(event.target.value))} /></label>
      <label>Measurement (ms)<input type="number" min="100" value={duration} onChange={(event) => setDuration(Number(event.target.value))} /></label>
      <label>DPR<select value={dpr} onChange={(event) => setDpr(Number(event.target.value))}><option value="0.5">0.5</option><option value="0.75">0.75</option><option value="1">1.0</option><option value="1.5">1.5</option></select></label>
      <label>FPS cap<select value={fps} onChange={(event) => setFps(event.target.value === 'uncapped' ? 'uncapped' : Number(event.target.value) as 30 | 60)}><option value="30">30</option><option value="60">60</option><option value="uncapped">uncapped</option></select></label>
      <label>Stage resolution<select value={stageSize} onChange={(event) => setStageSize(event.target.value as '1920x1080' | '1280x720')}><option value="1920x1080">1920×1080</option><option value="1280x720">1280×720</option></select></label>
      <label>Character<select value={characterId} onChange={(event) => setCharacterId(event.target.value)}><option value={MIXED_CHARACTER_ID}>mixed (balanced)</option>{CHARACTER_MANIFEST.characters.map((entry) => <option key={entry.id} value={entry.id}>{entry.id}</option>)}</select></label>
      <label>Animation<select value={animationMode} onChange={(event) => setAnimationMode(event.target.value as 'idle' | 'walk')}><option value="idle">Idle · Stand_and_Chat</option><option value="walk">Walk · Walking</option></select></label>
      <label>Clip preview<select value={previewClip} onChange={(event) => setPreviewClip(event.target.value)}>{MOMO_CLIP_NAMES.map((clip) => <option key={clip} value={clip}>{clip}</option>)}</select></label>
      <label><input type="checkbox" checked={npcEnabled} onChange={(event) => setNpcEnabled(event.target.checked)} /> Adaptive Bloom NPCs</label>
      <label><input type="checkbox" checked={shadows} onChange={(event) => setShadows(event.target.checked)} /> Shadows enabled</label>
      <label><input type="checkbox" checked={environment} onChange={(event) => setEnvironment(event.target.checked)} /> Environment enabled</label>
      <label><input type="checkbox" checked={vegetation} onChange={(event) => setVegetation(event.target.checked)} /> Vegetation</label>
      <label><input type="checkbox" checked={particles} onChange={(event) => setParticles(event.target.checked)} /> Particles</label>
      <label><input type="checkbox" checked={wind} onChange={(event) => setWind(event.target.checked)} /> Wind</label>
      <label>Environment quality<select value={quality} onChange={(event) => setQuality(event.target.value as 'low' | 'medium' | 'high')}><option>low</option><option>medium</option><option>high</option></select></label>
      <label>Manual time<select value={manualTime === null ? 'auto' : manualTime} onChange={(event) => setManualTime(event.target.value === 'auto' ? null : Number(event.target.value))}><option value="auto">Asia/Bangkok automatic</option><option value="360">06:00 morning</option><option value="720">12:00 daytime</option><option value="1080">18:00 sunset</option><option value="1320">22:00 night</option></select></label>
      <label>Time scrubber<input type="range" min="0" max="1439" value={manualTime ?? 720} onChange={(event) => setManualTime(Number(event.target.value))} />{manualTime === null ? 'automatic' : `${String(Math.floor(manualTime / 60)).padStart(2, '0')}:${String(manualTime % 60).padStart(2, '0')}`}</label>
    </fieldset>
    <div className="vision-actions"><button disabled={running} onClick={() => void run()}>{running ? 'Running…' : 'Run sequential benchmark'}</button><button disabled={running || !rows.length} onClick={exportJson}>Export JSON</button><button disabled={running || !rows.length} onClick={exportCsv}>Export CSV</button></div>
    <p role="status" className="vision-status">{message}</p><canvas ref={canvasRef} className="benchmark-canvas" aria-label="Production renderer benchmark canvas" />
    {rows.length > 0 && <div className="benchmark-results"><table><caption>Measured browser results</caption><thead><tr><th>Avatars</th><th>Render FPS</th><th>rAF FPS</th><th>rAF p50/p95/p99</th><th>CPU p50/p95</th><th>Calls</th><th>Triangles</th><th>Canvas</th></tr></thead><tbody>{rows.map((row) => <tr key={row.count}><td>{row.count}</td><td>{row.renderFps.toFixed(2)}</td><td>{row.rafFps.toFixed(2)}</td><td>{row.rafIntervalP50Ms.toFixed(1)} / {row.rafIntervalP95Ms.toFixed(1)} / {row.rafIntervalP99Ms.toFixed(1)} ms</td><td>{row.cpuP50Ms.toFixed(2)} / {row.cpuP95Ms.toFixed(2)} ms</td><td>{row.drawCalls}</td><td>{row.triangles}</td><td>{row.canvasWidth}×{row.canvasHeight}</td></tr>)}</tbody></table></div>}
    <footer>Counts: {counts.join(', ')} · DPR {dpr} · {shadows ? 'shadows on' : 'shadows off'} · offline local renderer</footer></main>;
}
