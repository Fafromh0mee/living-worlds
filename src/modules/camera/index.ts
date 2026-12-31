import type { CameraFrame, CameraSource, FrameSize } from '../../shared/contracts.ts';

let frameSequence = 0;
export const nextFrameId = () => ++frameSequence;
export interface WebcamOptions { width: number; height: number; frameRate?: number; deviceId?: string }

async function playVideo(video: HTMLVideoElement, signal: AbortSignal) {
  signal.throwIfAborted();
  let abort: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      video.play(),
      new Promise<never>((_, reject) => {
        abort = () => reject(new DOMException('Video start aborted', 'AbortError'));
        signal.addEventListener('abort', abort, { once: true });
        timer = setTimeout(() => reject(new Error('Video failed to start within 15 seconds')), 15000);
      }),
    ]);
    signal.throwIfAborted();
    if (!video.videoWidth || !video.videoHeight) throw new Error('Video has no decoded frames');
  } finally {
    if (abort) signal.removeEventListener('abort', abort);
    clearTimeout(timer);
  }
}

/** Common bounded capture path; HTMLVideoElement remains private to Core. */
export abstract class VideoFrameSource implements CameraSource {
  protected readonly video: HTMLVideoElement;
  protected active = false;
  protected signal: AbortSignal | null = null;
  private capturing = false;
  private captureEpoch = 0;
  private lastMediaTime = -1;
  private abortListener: (() => void) | null = null;
  constructor(video?: HTMLVideoElement) {
    this.video = video ?? document.createElement('video');
    this.video.muted = true; this.video.playsInline = true;
    this.video.preload = 'auto';
  }
  abstract start(signal: AbortSignal): Promise<FrameSize>;
  protected async begin(signal: AbortSignal): Promise<FrameSize> {
    this.signal = signal;
    this.abortListener = () => this.stop();
    signal.addEventListener('abort', this.abortListener, { once: true });
    await playVideo(this.video, signal);
    this.active = true; this.lastMediaTime = -1;
    return { width: this.video.videoWidth, height: this.video.videoHeight };
  }
  get ended() { return this.video.ended; }
  get mediaTimeSeconds() { return this.video.currentTime; }
  get durationSeconds() { return this.video.duration; }
  async capture(): Promise<CameraFrame | null> {
    const stream = this.video.srcObject;
    if (this.active && stream && 'getTracks' in stream && (stream as MediaStream).getTracks().some(
      (track) => track.kind === 'video' && track.readyState === 'ended')) throw new Error('Camera stream ended; reconnect it and start again');
    if (!this.active || this.signal?.aborted || this.capturing || this.video.readyState < 2
      || this.video.paused || this.video.ended || this.video.currentTime === this.lastMediaTime) return null;
    this.capturing = true;
    const epoch = this.captureEpoch;
    const time = this.video.currentTime;
    const capturedAtMs = performance.now();
    try {
      const bitmap = await createImageBitmap(this.video);
      if (!this.active || this.signal?.aborted || epoch !== this.captureEpoch) { bitmap.close(); return null; }
      this.lastMediaTime = time;
      return { bitmap, sourceSize: { width: bitmap.width, height: bitmap.height }, frameId: nextFrameId(), capturedAtMs };
    } finally { this.capturing = false; }
  }
  stop() {
    this.active = false; this.captureEpoch++;
    if (this.abortListener) this.signal?.removeEventListener('abort', this.abortListener);
    this.abortListener = null;
    this.video.pause();
    const stream = this.video.srcObject;
    if (stream && 'getTracks' in stream) (stream as MediaStream).getTracks().forEach((track) => track.stop());
    this.video.srcObject = null;
    this.video.removeAttribute('src');
    this.video.load();
  }
}

export class WebcamSource extends VideoFrameSource {
  private readonly options: WebcamOptions;
  private readonly devices: Pick<MediaDevices, 'getUserMedia'>;
  private generation = 0;
  constructor(options: WebcamOptions, video?: HTMLVideoElement, devices?: Pick<MediaDevices, 'getUserMedia'>) {
    super(video);
    if (![options.width, options.height, options.frameRate ?? 30].every((n) => Number.isFinite(n) && n > 0)) throw new RangeError('Invalid camera resolution/frame rate');
    this.options = options;
    this.devices = devices ?? navigator.mediaDevices;
  }
  async start(signal: AbortSignal) {
    signal.throwIfAborted();
    if (!this.devices?.getUserMedia) throw new Error('Camera requires localhost/HTTPS and browser permission');
    this.stop();
    const generation = ++this.generation;
    const stream = await this.devices.getUserMedia({ audio: false, video: {
      width: { ideal: this.options.width }, height: { ideal: this.options.height },
      frameRate: { ideal: this.options.frameRate ?? 30 }, facingMode: 'user',
      ...(this.options.deviceId ? { deviceId: { exact: this.options.deviceId } } : {}),
    } });
    if (signal.aborted || generation !== this.generation) {
      stream.getTracks().forEach((track) => track.stop());
      throw new DOMException('Camera start superseded or aborted', 'AbortError');
    }
    this.video.srcObject = stream;
    try { return await this.begin(signal); } catch (error) { this.stop(); throw error; }
  }
  override stop() { ++this.generation; super.stop(); }
}

/** Selected local video, played muted once in real time. Never uploaded or persisted. */
export class FileVideoSource extends VideoFrameSource {
  private readonly file: File;
  private objectUrl: string | null = null;
  constructor(file: File) { super(); this.file = file; }
  async start(signal: AbortSignal) {
    signal.throwIfAborted(); this.stop();
    this.objectUrl = URL.createObjectURL(this.file);
    this.video.src = this.objectUrl;
    try { return await this.begin(signal); } catch (error) { this.stop(); throw error; }
  }
  override stop() {
    super.stop();
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = null;
  }
}

/** Finite still-image replay for deterministic inference throughput measurements. */
export class ImageFrameSource implements CameraSource {
  private readonly file: File;
  private image: ImageBitmap | null = null;
  private signal: AbortSignal | null = null;
  private abortListener: (() => void) | null = null;
  private capturing = false;
  private generation = 0;
  constructor(file: File) { this.file = file; }
  async start(signal: AbortSignal) {
    signal.throwIfAborted(); this.stop(); this.signal = signal;
    const generation = ++this.generation;
    const image = await createImageBitmap(this.file);
    if (signal.aborted || generation !== this.generation) {
      image.close(); throw new DOMException('Image start superseded or aborted', 'AbortError');
    }
    this.image = image;
    this.abortListener = () => this.stop();
    signal.addEventListener('abort', this.abortListener, { once: true });
    return { width: image.width, height: image.height };
  }
  async capture(): Promise<CameraFrame | null> {
    if (!this.image || this.signal?.aborted || this.capturing) return null;
    this.capturing = true;
    const generation = this.generation;
    try {
      const capturedAtMs = performance.now();
      const bitmap = await createImageBitmap(this.image);
      if (!this.image || this.signal?.aborted || generation !== this.generation) { bitmap.close(); return null; }
      return { bitmap, frameId: nextFrameId(), capturedAtMs, sourceSize: { width: bitmap.width, height: bitmap.height } };
    } finally { this.capturing = false; }
  }
  stop() {
    this.generation++;
    if (this.abortListener) this.signal?.removeEventListener('abort', this.abortListener);
    this.abortListener = null;
    this.image?.close(); this.image = null;
  }
}
