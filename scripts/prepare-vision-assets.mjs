import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const model = await readFile('public/models/yunet.onnx');
if (sha256(model) !== '8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4') {
  throw new Error('Pinned YuNet model is missing/corrupt; restore public/models/yunet.onnx');
}
// package.json is not an exported subpath; resolve the public WASM asset instead.
const wasmUrl = new URL(import.meta.resolve('onnxruntime-web/ort-wasm-simd-threaded.wasm'));
const dist = new URL('./', wasmUrl);
const pkg = JSON.parse(await readFile(new URL('../package.json', dist), 'utf8'));
if (pkg.version !== '1.31.1') throw new Error('Update the vision asset manifest deliberately after changing ORT');
await mkdir('public/runtime', { recursive: true });
const files = [];
for (const name of ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs']) {
  const source = fileURLToPath(new URL(name, dist));
  const bytes = await readFile(source);
  await copyFile(source, `public/runtime/${name}`);
  files.push({ name, bytes: bytes.length, sha256: sha256(bytes) });
}
await writeFile('public/runtime/manifest.json', JSON.stringify({
  package: 'onnxruntime-web', version: pkg.version, license: 'MIT',
  source: 'https://github.com/microsoft/onnxruntime/tree/v1.31.1', files,
}, null, 2) + '\n');
console.log('Verified pinned YuNet and prepared local ORT 1.31.1 WASM assets (no network).');
