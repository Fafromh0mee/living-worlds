'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { DEFAULT_OPERATOR_SETTINGS, readOperatorSettings, writeOperatorSettings, type OperatorSettings } from '../config/operator';

export function OperatorShell() {
  const [settings, setSettings] = useState<OperatorSettings>(() => readOperatorSettings());
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => { if (!navigator.mediaDevices?.enumerateDevices) return; void navigator.mediaDevices.enumerateDevices().then((items) => setDevices(items.filter((item) => item.kind === 'videoinput'))).catch(() => setDevices([])); }, []);
  const update = <K extends keyof OperatorSettings>(key: K, value: OperatorSettings[K]) => setSettings((current) => ({ ...current, [key]: value }));
  const save = () => { writeOperatorSettings(settings); };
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
    <div className="vision-actions"><button onClick={save}>Save settings</button><button onClick={() => { setSettings(DEFAULT_OPERATOR_SETTINGS); writeOperatorSettings(DEFAULT_OPERATOR_SETTINGS); }}>Reset defaults</button><Link className="button" href="/experience">Launch experience</Link><Link className="button" href="/">Open diagnostics</Link></div>
    <p className="vision-status">Camera and WebGL status are reported on the experience page. If a camera disconnects or WebGL is lost, restart from that page.</p>
  </main>;
}
