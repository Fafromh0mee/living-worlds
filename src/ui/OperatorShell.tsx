'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { DEFAULT_OPERATOR_SETTINGS, readOperatorSettings, writeOperatorSettings, type OperatorSettings } from '../config/operator';
import { createOperatorId, openOperatorSync } from '../runtime/operator-sync';

export function OperatorShell() {
  const [settings, setSettings] = useState<OperatorSettings>(() => readOperatorSettings());
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [connection, setConnection] = useState('waiting for experience');
  const [previewFps, setPreviewFps] = useState<0 | 5 | 10 | 15>(10);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewAge, setPreviewAge] = useState<number | null>(null);
  const syncId = useRef(createOperatorId('operator'));
  const sync = useRef<ReturnType<typeof openOperatorSync> | null>(null);
  useEffect(() => { sync.current = openOperatorSync((message) => { if (message.type === 'heartbeat') setConnection('connected'); if (message.type === 'telemetry') setConnection(`connected · ${String(message.telemetry.camera ?? 'camera')}`); if (message.type === 'ack') setConnection(`connected · ${message.status}`); if (message.type === 'preview-frame') { const url = URL.createObjectURL(message.blob); setPreviewUrl((old) => { if (old) URL.revokeObjectURL(old); return url; }); setPreviewAge(Date.now() - message.at); } }); return () => { sync.current?.send({ type: 'preview-unsubscribe', id: syncId.current, at: Date.now() }); sync.current?.close(); if (previewUrl) URL.revokeObjectURL(previewUrl); }; }, []);
  useEffect(() => { sync.current?.send(previewFps ? { type: 'preview-subscribe', id: syncId.current, at: Date.now(), fps: previewFps, width: 640, height: 360 } : { type: 'preview-unsubscribe', id: syncId.current, at: Date.now() }); }, [previewFps]);
  useEffect(() => { if (!navigator.mediaDevices?.enumerateDevices) return; void navigator.mediaDevices.enumerateDevices().then((items) => setDevices(items.filter((item) => item.kind === 'videoinput'))).catch(() => setDevices([])); }, []);
  const update = <K extends keyof OperatorSettings>(key: K, value: OperatorSettings[K]) => setSettings((current) => ({ ...current, [key]: value }));
  const save = () => { writeOperatorSettings(settings); sync.current?.send({ type: 'settings', id: syncId.current, at: Date.now(), settings }); };
  return <main className="operator"><header><p className="eyebrow">Living Worlds · Operator</p><h1>Experience controls</h1><p>Settings are stored locally on this kiosk. The public display only runs the experience route.</p></header>
    <fieldset className="vision-controls"><legend>Vision and presentation</legend>
      <label>Camera<select value={settings.cameraResolution} onChange={(e) => update('cameraResolution', e.target.value as OperatorSettings['cameraResolution'])}><option>640x480</option><option>1280x720</option><option>1920x1080</option></select></label>
      <label>Camera device<select value={settings.deviceId} onChange={(e) => update('deviceId', e.target.value)}><option value="">Default camera</option>{devices.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Camera ${device.deviceId.slice(0, 6)}`}</option>)}</select></label>
      <label>Detection rate<select value={settings.detectionFps} onChange={(e) => update('detectionFps', Number(e.target.value))}><option value="10">10 Hz</option><option value="15">15 Hz</option><option value="30">30 Hz</option></select></label>
      <label>Confidence<input type="number" min="0.1" max="1" step="0.05" value={settings.confidence} onChange={(e) => update('confidence', Number(e.target.value))} /></label>
      <label>Player capacity<input type="number" min="1" max="100" value={settings.capacity} onChange={(e) => update('capacity', Number(e.target.value))} /></label>
      <label>Character scale<input type="number" min="0.5" max="2" step="0.05" value={settings.characterScale} onChange={(e) => update('characterScale', Number(e.target.value))} /></label>
      <label><input type="checkbox" checked={settings.npcEnabled} onChange={(e) => update('npcEnabled', e.target.checked)} /> Adaptive NPCs</label>
      <label>Background<select value={settings.background} onChange={(e) => update('background', e.target.value as OperatorSettings['background'])}><option value="interactive">Interactive forest</option><option value="video">Enchanted forest video</option></select></label>
      <label>Graphics preset<select value={settings.graphics} onChange={(e) => update('graphics', e.target.value as OperatorSettings['graphics'])}><option>low</option><option>medium</option><option>high</option></select></label>
      <label>Render DPR<input type="number" min="0.5" max="1.5" step="0.05" value={settings.dpr} onChange={(e) => update('dpr', Number(e.target.value))} /></label>
    </fieldset>
    <section className="operator-preview"><div className="operator-preview-head"><strong>Experience preview</strong><select value={previewFps} onChange={(e) => setPreviewFps(Number(e.target.value) as 0 | 5 | 10 | 15)}><option value="0">Off</option><option value="5">5 FPS</option><option value="10">10 FPS</option><option value="15">15 FPS</option></select><span>{previewUrl && previewAge !== null && previewAge < 1500 ? 'Live' : 'Disconnected / stale'} · {previewAge === null ? '—' : `${previewAge} ms`}</span></div><div className="operator-preview-frame">{previewUrl ? <img src={previewUrl} alt="Live experience preview" /> : <span>Preview is off or waiting for experience</span>}</div></section>
    <label><input type="checkbox" checked={settings.shadows} onChange={(e) => update('shadows', e.target.checked)} /> Contact shadows</label><label><input type="checkbox" checked={settings.vegetation} onChange={(e) => update('vegetation', e.target.checked)} /> Vegetation</label><label><input type="checkbox" checked={settings.particles} onChange={(e) => update('particles', e.target.checked)} /> Particles</label><label><input type="checkbox" checked={settings.wind} onChange={(e) => update('wind', e.target.checked)} /> Wind</label>
    <div className="vision-actions"><button onClick={save}>Apply live settings</button><button onClick={() => { setSettings(DEFAULT_OPERATOR_SETTINGS); writeOperatorSettings(DEFAULT_OPERATOR_SETTINGS); sync.current?.send({ type: 'command', id: syncId.current, at: Date.now(), command: 'reset' }); }}>Reset defaults</button><button onClick={() => sync.current?.send({ type: 'command', id: syncId.current, at: Date.now(), command: 'restart' })}>Restart experience</button><Link className="button" href="/experience">Launch experience</Link><Link className="button" href="/">Open diagnostics</Link></div>
    <p className="vision-status">Connection: {connection}. Camera/WebGL status and 2 Hz telemetry arrive from the experience window.</p>
  </main>;
}
