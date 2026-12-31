// Optional Chrome DevTools harness: no additional browser/test dependency.
// Start a dedicated headless Chrome with remote-debugging-port=9223 first.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

const debugUrl = process.env.VISION_CDP_URL ?? 'http://127.0.0.1:9223';
const appUrl = process.env.VISION_APP_URL ?? 'http://localhost:3000';
const media = process.argv.slice(2).map((file) => resolve(file));
assert.ok(media.length, 'Supply at least one local image/video path');
const target = await (await fetch(`${debugUrl}/json/new?${encodeURIComponent(appUrl)}`, { method: 'PUT' })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let sequence = 0;
const pending = new Map();
const errors = [];
const requests = new Set();
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++sequence;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
});
ws.onmessage = ({ data }) => {
  const message = JSON.parse(data);
  if (message.id) {
    const callback = pending.get(message.id); pending.delete(message.id);
    if (message.error) callback?.reject(new Error(message.error.message)); else callback?.resolve(message.result);
  } else if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
  else if (message.method === 'Network.requestWillBeSent') requests.add(message.params.request.url);
  else if (message.method === 'Target.attachedToTarget') {
    void send('Network.enable', {}, message.params.sessionId);
    void send('Runtime.enable', {}, message.params.sessionId);
  }
};
const evaluate = async (expression) => {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result.value;
};
try {
  await send('Runtime.enable'); await send('Network.enable'); await send('Page.enable');
  await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  await send('Page.navigate', { url: appUrl });
  for (let i = 0; i < 100; i++) {
    if (await evaluate("!!document.querySelector('canvas[data-vision-ready=true]')")) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  // Optional expected count applies to every selected file. Omit for mixed datasets.
  if (process.env.VISION_EXPECTED_FACES !== undefined) {
    const value = Number(process.env.VISION_EXPECTED_FACES);
    await evaluate("[...document.querySelectorAll('input[type=number]')].at(-1).focus()");
    await send('Input.insertText', { text: String(value) });
  }
  const { root } = await send('DOM.getDocument');
  const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: 'input[type=file]' });
  await send('DOM.setFileInputFiles', { nodeId, files: media });
  await evaluate("[...document.querySelectorAll('button')].find(el => el.textContent.startsWith('Benchmark')).click()");
  let complete = false;
  for (let i = 0; i < 600; i++) {
    const status = await evaluate("({text:document.querySelector('[role=status]').textContent, rows:document.querySelectorAll('tbody tr').length, idle:![...document.querySelectorAll('button')].find(el=>el.textContent==='Export aggregate metrics').disabled})");
    if (status.text.includes('complete') && status.rows === media.length && status.idle) { complete = true; break; }
    if (/error|failed|mismatch|unavailable|Unsupported|Could not/i.test(status.text)) throw new Error(status.text);
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(complete, 'Benchmark did not finish within 60 seconds');
  const result = await evaluate(`(async () => {
    const create = URL.createObjectURL, click = HTMLAnchorElement.prototype.click;
    let report;
    URL.createObjectURL = function(blob) { if(blob.type==='application/json') report=blob.text().then(JSON.parse); return create.call(URL,blob); };
    HTMLAnchorElement.prototype.click = function() {};
    try { [...document.querySelectorAll('button')].find(el=>el.textContent==='Export aggregate metrics').click(); return await report; }
    finally { URL.createObjectURL=create; HTMLAnchorElement.prototype.click=click; }
  })()`);
  assert.equal(result.results.length, media.length);
  for (const run of result.results) {
    assert.ok(run.completed, 'A media run failed');
    assert.ok(run.report.measuredFrames > 0, 'No measured frames');
  }
  const lifecycleChecks = [];
  if (process.env.VISION_LIFECYCLE === '1') {
    const click = (text) => evaluate(`[...document.querySelectorAll('button')].find(el=>el.textContent===${JSON.stringify(text)}).click()`);
    const waitFor = async (expression) => {
      for (let i = 0; i < 400; i++) {
        if (await evaluate(expression)) return;
        await new Promise((r) => setTimeout(r, 50));
      }
      throw new Error(`Timed out: ${expression}`);
    };
    await evaluate("navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Synthetic denial','NotAllowedError')}");
    await click('Start webcam');
    await waitFor("document.querySelector('[role=status]').textContent.includes('NotAllowedError')");
    assert.equal(await evaluate("document.querySelector('button').disabled"), false);
    lifecycleChecks.push('denied camera permission recovers');
    await evaluate(`(() => {
      const select=document.querySelector('select'); select.value='1280x720'; select.dispatchEvent(new Event('change',{bubbles:true}));
      window.syntheticStreams=[]; window.syntheticTimers=[];
      navigator.mediaDevices.getUserMedia=async constraints=>{
        window.lastConstraints=constraints;
        const canvas=document.createElement('canvas'); canvas.width=constraints.video.width.ideal; canvas.height=constraints.video.height.ideal;
        const ctx=canvas.getContext('2d'); const draw=()=>{ctx.fillStyle='#123456';ctx.fillRect(0,0,canvas.width,canvas.height);}; draw();
        window.syntheticTimers.push(setInterval(draw,33));
        const stream=canvas.captureStream(30); window.syntheticStreams.push(stream); return stream;
      };
    })()`);
    await click('Start webcam');
    await waitFor("document.querySelector('[role=status]').textContent.includes('actual source 1280×720')");
    await waitFor("Number(document.querySelectorAll('.vision-metrics dd')[1].textContent.split('/')[1])>0");
    await click('Stop');
    await waitFor("document.querySelector('[role=status]').textContent.startsWith('Stopped.')");
    assert.ok(await evaluate("window.syntheticStreams.every(s=>s.getTracks().every(t=>t.readyState==='ended'))"));
    assert.equal(await evaluate("window.lastConstraints.video.width.ideal"), 1280);
    lifecycleChecks.push('1280x720 synthetic camera processes and stops tracks');
    await evaluate(`window.syntheticTimers.forEach(clearInterval); window.NativeWorker=window.Worker;
      window.Worker=class extends window.NativeWorker { postMessage(message,...args){
        if(message.type==='initialize') message.options.modelUrl='/models/missing.onnx'; super.postMessage(message,...args);
      } }`);
    await click('Start webcam');
    await waitFor("document.querySelector('[role=status]').textContent.includes('YuNet model unavailable (404)')");
    assert.equal(await evaluate("document.querySelector('button').disabled"), false);
    await evaluate("window.Worker=window.NativeWorker");
    lifecycleChecks.push('missing model fails visibly and recovers controls');
  }
  const external = [...requests].filter((url) => /^https?:/.test(url) && new URL(url).origin !== new URL(appUrl).origin);
  assert.deepEqual(external, [], 'Runtime made external network requests');
  assert.deepEqual(errors, [], 'Browser runtime exceptions occurred');
  console.log(JSON.stringify({ browser: await send('Browser.getVersion'), reports: result,
    localRequestCount: requests.size, externalRequests: external, runtimeExceptions: errors, lifecycleChecks }, null, 2));
} finally {
  await send('Page.close').catch(() => {});
  ws.close();
}
