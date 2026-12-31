const endpoint = process.env.VISION_CDP_URL || 'http://127.0.0.1:9222';
const appUrl = process.env.VISION_APP_URL || 'http://localhost:3000';
const target = await (await fetch(`${endpoint}/json/new?${encodeURIComponent(appUrl)}`, { method: 'PUT' })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl); let id = 0; const pending = new Map();
ws.onmessage = ({ data }) => { const message = JSON.parse(data); if (message.id && pending.has(message.id)) { const p = pending.get(message.id); pending.delete(message.id); if (message.error) p.reject(new Error(message.error.message)); else p.resolve(message.result); } };
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
const send = (method, params = {}) => new Promise((resolve, reject) => { const requestId = ++id; pending.set(requestId, { resolve, reject }); ws.send(JSON.stringify({ id: requestId, method, params })); });
for (let attempt = 0; attempt < 20; attempt++) {
  const probe = await send('Runtime.evaluate', { expression: "typeof window.__livingWorldsRunWebglBenchmark", returnByValue: true });
  if (probe.result?.value === 'function') break;
  await new Promise((resolve) => setTimeout(resolve, 250));
  if (attempt === 19) {
    const state = await send('Runtime.evaluate', { expression: '({ ready: document.readyState, title: document.title, text: document.body?.innerText?.slice(0,120) })', returnByValue: true });
    throw new Error(`WebGL benchmark hook unavailable after page load: ${JSON.stringify(state.result?.value)}`);
  }
}
const warmupMs = Number(process.env.RENDER_WARMUP_MS ?? 1000);
const measureMs = Number(process.env.RENDER_MEASURE_MS ?? 3000);
const expression = `window.__livingWorldsRunWebglBenchmark({warmupMs:${warmupMs},measureMs:${measureMs}})`;
const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || 'browser evaluation failed');
const rows = result.result.value;
console.log(JSON.stringify({ basis: 'measured browser WebGL placeholder loop', rows }, null, 2));
ws.close();
