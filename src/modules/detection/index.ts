import type { CameraFrame, DetectionFrame, FaceDetector } from '../../shared/contracts.ts';
import type { YuNetOptions } from './engine.ts';
import type { VisionRequest, VisionResponse } from './protocol.ts';

/** Main-thread port. Owns the worker; never transfers the caller-owned bitmap. */
export class WorkerFaceDetector implements FaceDetector {
  readonly kind = 'yunet' as const;
  private worker: Worker | null = null;
  private sequence = 0;
  private pending: { resolve: (value: DetectionFrame | undefined) => void; reject: (reason: unknown) => void; cleanup: () => void; id: number } | null = null;
  private ready = false;
  private busy = false;
  private disposed = false;
  private readonly options: YuNetOptions;
  private readonly createWorker: () => Worker;
  constructor(options: YuNetOptions, createWorker = () => new Worker(new URL('./yunet.worker.ts', import.meta.url), { type: 'module' })) {
    this.options = options; this.createWorker = createWorker;
  }
  async initialize(signal: AbortSignal) {
    signal.throwIfAborted();
    if (this.worker || this.disposed) throw new Error('Detector already initialized or disposed');
    this.worker = this.createWorker();
    this.worker.onmessage = ({ data }: MessageEvent<VisionResponse>) => {
      if (!this.pending || this.pending.id !== data.id) return;
      const pending = this.pending; this.pending = null; pending.cleanup();
      if (data.error) pending.reject(new Error(data.error)); else pending.resolve(data.result);
    };
    this.worker.onerror = (event) => { event.preventDefault(); this.fail(new Error('Vision worker failed to load or execute')); };
    this.worker.onmessageerror = () => this.fail(new Error('Vision worker response could not be decoded'));
    try {
      await this.request({ id: ++this.sequence, type: 'initialize', options: this.options }, signal, [], 30000);
      signal.throwIfAborted();
      this.ready = true;
    } catch (error) { await this.dispose(); throw error; }
  }
  private fail(error: unknown) {
    const pending = this.pending; this.pending = null;
    pending?.cleanup(); pending?.reject(error);
    this.ready = false;
    this.worker?.terminate(); this.worker = null;
  }
  private request(message: VisionRequest, signal: AbortSignal, transfer: Transferable[], timeoutMs: number) {
    return new Promise<DetectionFrame | undefined>((resolve, reject) => {
      if (!this.worker || this.pending || signal.aborted) { reject(new Error('Worker unavailable or operation aborted')); return; }
      const abort = () => this.fail(new DOMException('Vision operation aborted', 'AbortError'));
      const timer = setTimeout(() => this.fail(new Error('Vision worker timed out; stop and retry')), timeoutMs);
      const cleanup = () => { clearTimeout(timer); signal.removeEventListener('abort', abort); };
      this.pending = { id: message.id, resolve, reject, cleanup };
      signal.addEventListener('abort', abort, { once: true });
      try { this.worker.postMessage(message, transfer); } catch (error) { this.fail(error); }
    });
  }
  async detect(frame: CameraFrame, signal: AbortSignal): Promise<DetectionFrame> {
    signal.throwIfAborted();
    if (!this.ready || this.busy) throw new Error('Detector not ready or inference already in flight');
    this.busy = true;
    let clone: ImageBitmap | undefined;
    try {
      clone = await createImageBitmap(frame.bitmap);
      signal.throwIfAborted();
      const result = await this.request({ id: ++this.sequence, type: 'detect', frame: { ...frame, bitmap: clone } }, signal, [clone], 15000);
      if (!result) throw new Error('Missing detection result');
      return result;
    } finally { clone?.close(); this.busy = false; }
  }
  async dispose() { this.disposed = true; this.fail(new DOMException('Detector disposed', 'AbortError')); }
}
