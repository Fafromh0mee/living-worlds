import type { CameraFrame, DetectionFrame, FaceDetector } from '../../shared/contracts.ts';
import { decodeYuNet, DEFAULT_DECODE, letterboxFor, rgbaToBgr, YUNET_OUTPUTS, YUNET_SHA256, YUNET_SIZE } from './yunet-codec.ts';
import type { DecodeOptions, HeadTensor } from './yunet-codec.ts';
import type { InferenceSession } from 'onnxruntime-web/wasm';

export interface YuNetOptions {
  modelUrl: string;
  runtimeBaseUrl: string;
  scoreThreshold?: number;
  nmsThreshold?: number;
  maxFaces?: number;
}

/** Worker-only implementation. The public adapter is WorkerFaceDetector. */
export class YuNetEngine implements FaceDetector {
  readonly kind = 'yunet' as const;
  private session: InferenceSession | null = null;
  private ort: typeof import('onnxruntime-web/wasm') | null = null;
  private canvas: OffscreenCanvas | null = null;
  private busy = false;
  private disposed = false;
  private readonly options: YuNetOptions;
  constructor(options: YuNetOptions) { this.options = options; }

  async initialize(signal: AbortSignal): Promise<void> {
    signal.throwIfAborted();
    if (this.disposed || this.session) throw new Error('Detector already initialized or disposed');
    const modelUrl = new URL(this.options.modelUrl, self.location.href);
    const runtimeBase = new URL(this.options.runtimeBaseUrl, self.location.href);
    if (modelUrl.origin !== self.location.origin || runtimeBase.origin !== self.location.origin) {
      throw new Error('Vision assets must be served from this kiosk origin');
    }
    const response = await fetch(modelUrl, { signal, cache: 'no-cache' });
    if (!response.ok) throw new Error(`YuNet model unavailable (${response.status}); run pnpm vision:assets`);
    const model = await response.arrayBuffer();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', model));
    if (Array.from(digest, (n) => n.toString(16).padStart(2, '0')).join('') !== YUNET_SHA256) {
      throw new Error('YuNet checksum mismatch: expected pinned OpenCV 2023mar model');
    }
    signal.throwIfAborted();
    this.ort = await import('onnxruntime-web/wasm');
    this.ort.env.wasm.numThreads = 1;
    this.ort.env.wasm.proxy = false; // This engine already lives in our dedicated worker.
    this.ort.env.wasm.wasmPaths = {
      wasm: new URL('ort-wasm-simd-threaded.wasm', runtimeBase).href,
      mjs: new URL('ort-wasm-simd-threaded.mjs', runtimeBase).href,
    };
    this.ort.env.wasm.initTimeout = 20000;
    this.session = await this.ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    try {
      signal.throwIfAborted();
      const input = this.session.inputMetadata[0];
      if (this.session.inputNames.length !== 1 || !input.isTensor || input.type !== 'float32'
        || input.shape.join(',') !== '1,3,640,640'
        || YUNET_OUTPUTS.some((name) => !this.session!.outputNames.includes(name))) {
        throw new Error('Unsupported YuNet model input/output schema');
      }
      this.canvas = new OffscreenCanvas(YUNET_SIZE, YUNET_SIZE);
    } catch (error) { await this.dispose(); throw error; }
  }

  async detect(frame: CameraFrame, signal: AbortSignal): Promise<DetectionFrame> {
    signal.throwIfAborted();
    if (!this.session || !this.canvas || !this.ort || this.disposed) throw new Error('Detector not ready');
    if (this.busy) throw new Error('Concurrent inference is not supported');
    this.busy = true;
    let input: InstanceType<typeof this.ort.Tensor> | undefined;
    let outputs: Awaited<ReturnType<InferenceSession['run']>> | undefined;
    try {
      const started = performance.now();
      const transform = letterboxFor(frame.sourceSize);
      const context = this.canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('Offscreen canvas 2D is unavailable');
      context.fillStyle = '#000';
      context.fillRect(0, 0, YUNET_SIZE, YUNET_SIZE);
      context.drawImage(frame.bitmap, 0, 0, transform.resizedWidth, transform.resizedHeight);
      const data = rgbaToBgr(context.getImageData(0, 0, YUNET_SIZE, YUNET_SIZE).data);
      input = new this.ort.Tensor('float32', data, [1, 3, YUNET_SIZE, YUNET_SIZE]);
      outputs = await this.session.run({ [this.session.inputNames[0]]: input });
      signal.throwIfAborted();
      const heads: Record<string, HeadTensor> = {};
      for (const name of YUNET_OUTPUTS) {
        const tensor = outputs[name];
        if (!tensor || tensor.type !== 'float32' || !(tensor.data instanceof Float32Array)) throw new Error(`Invalid output ${name}`);
        heads[name] = { data: tensor.data, dims: tensor.dims };
      }
      const options: DecodeOptions = { ...DEFAULT_DECODE,
        scoreThreshold: this.options.scoreThreshold ?? DEFAULT_DECODE.scoreThreshold,
        nmsThreshold: this.options.nmsThreshold ?? DEFAULT_DECODE.nmsThreshold,
        maxFaces: this.options.maxFaces ?? DEFAULT_DECODE.maxFaces };
      const faces = decodeYuNet(heads, transform, options);
      return { frameId: frame.frameId, capturedAtMs: frame.capturedAtMs, sourceSize: frame.sourceSize,
        faces, inferenceMs: performance.now() - started };
    } finally {
      input?.dispose();
      if (outputs) for (const tensor of Object.values(outputs)) tensor.dispose();
      this.busy = false;
    }
  }
  async dispose() {
    this.disposed = true;
    const session = this.session;
    this.session = null; this.canvas = null;
    await session?.release();
  }
}
