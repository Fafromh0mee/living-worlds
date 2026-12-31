/** Contract v1. Plain data only; no React, Three.js, or ONNX imports. */
export type TrackId = `track-${number}`;
export type FrameId = number;

/** Normalized [0,1], origin top-left; x right, y down. */
export interface Point2 { readonly x: number; readonly y: number }
export interface Box2 extends Point2 { readonly width: number; readonly height: number }
export interface FrameSize { readonly width: number; readonly height: number }
export interface FrameStamp {
  readonly frameId: FrameId;
  /** performance.now() time at capture, shared main-thread time origin. */
  readonly capturedAtMs: number;
}

/** Unmirrored source-camera pixels. Preprocessing must undo resize/letterbox. */
export interface FaceDetection {
  readonly boxPx: Box2;
  readonly confidence: number;
  /** Anatomical labels stay attached when x is mirrored. */
  readonly landmarksPx?: Readonly<Partial<Record<
    'leftEye' | 'rightEye' | 'nose' | 'leftMouth' | 'rightMouth', Point2
  >>>;
}
export interface DetectionFrame extends FrameStamp {
  readonly sourceSize: FrameSize;
  readonly faces: readonly FaceDetection[];
  readonly inferenceMs: number;
}

/** Ephemeral spatial association only; never identity recognition. */
export interface TrackedPerson {
  readonly id: TrackId;
  /** Already mirrored and normalized. Full camera aspect ratio is preserved. */
  readonly face: Box2;
  readonly center: Point2;
  readonly confidence: number;
  readonly state: 'visible' | 'coasting';
  readonly firstSeenAtMs: number;
  readonly lastSeenAtMs: number;
}
export interface TrackingFrame extends FrameStamp {
  readonly coordinateSpace: 'mirrored-normalized';
  /** Enables renderer contain-fit without access to the camera. */
  readonly sourceSize: FrameSize;
  readonly people: readonly TrackedPerson[];
}
export interface Tracker {
  /** Reject duplicate/out-of-order frame IDs; returns a fresh immutable snapshot. */
  update(frame: DetectionFrame): TrackingFrame;
  /** Expire/coast tracks even when inference stalls. Never fabricate observations. */
  advance(nowMs: number): TrackingFrame;
  /** Clear active tracks; do not reuse IDs within this page session. */
  reset(): void;
}

/** Camera pixels stay inside camera/detection; never sent to rendering or storage. */
export interface CameraFrame extends FrameStamp {
  readonly sourceSize: FrameSize;
  readonly bitmap: ImageBitmap;
}
export interface CameraSource {
  start(signal: AbortSignal): Promise<FrameSize>;
  /** At most one frame in flight; consumer owns bitmap.close(). */
  capture(): Promise<CameraFrame | null>;
  stop(): void;
}
export interface FaceDetector {
  readonly kind: 'yunet';
  initialize(signal: AbortSignal): Promise<void>;
  /** Borrows bitmap until resolved; caller closes it, including on failure. */
  detect(frame: CameraFrame, signal: AbortSignal): Promise<DetectionFrame>;
  dispose(): Promise<void>;
}

export interface WorldConfig {
  readonly id: 'living-garden';
  /** Local wall-clock hours, default 24; smaller values are operator demo mode. */
  readonly dayLengthHours: number;
}
export interface WorldState {
  readonly id: WorldConfig['id'];
  /** [0,1): local midnight=0, noon=.5 at default day length. */
  readonly dayPhase: number;
}
export interface WorldController {
  update(wallClockMs: number): WorldState;
  dispose(): void;
}
export interface CompanionState {
  readonly id: string;
  readonly targetTrackId: TrackId | null;
  readonly behavior: 'idle' | 'approach' | 'follow' | 'wave' | 'rest' | 'wander' | 'greet' | 'companion' | 'exit';
  /** Mirrored normalized stage position, independent of camera imagery. */
  readonly position: Point2;
  readonly characterId?: string;
  readonly scale?: number;
}
export interface CompanionController {
  update(tracking: TrackingFrame, world: WorldState, deltaSeconds: number): readonly CompanionState[];
  reset(): void;
}
export interface SceneSnapshot {
  readonly nowMs: number;
  /** Seconds, clamped to [0,.1] after stalls. */
  readonly deltaSeconds: number;
  readonly tracking: TrackingFrame;
  readonly world: WorldState;
  readonly companions: readonly CompanionState[];
}
export interface ViewportSize extends FrameSize { readonly pixelRatio: number }
export interface RendererOptions {
  readonly canvas: HTMLCanvasElement;
  readonly viewport: ViewportSize;
  readonly characterUrl: string;
  readonly signal: AbortSignal;
  readonly characterId?: string;
  readonly shadows?: boolean;
  readonly videoBackground?: boolean;
  readonly previewClip?: string;
  readonly characterScale?: number;
  readonly onFrameRendered?: () => void;
  readonly environment?: {
    readonly enabled?: boolean; readonly vegetation?: boolean; readonly particles?: boolean; readonly wind?: boolean;
    readonly quality?: 'low' | 'medium' | 'high'; readonly manualTimeMinutes?: number | null;
  };
}
export interface SceneRenderer {
  /** Runtime owns requestAnimationFrame; renderer must not create another loop. */
  render(snapshot: SceneSnapshot): void;
  resize(viewport: ViewportSize): void;
  /** Idempotent; frees GPU objects, animations, listeners, and pending loaders. */
  dispose(): void;
}
/** Claude exports createRenderer with this signature from modules/rendering/index.ts. */
export type RendererFactory = (options: RendererOptions) => Promise<SceneRenderer>;
export type WorldFactory = (config: WorldConfig) => WorldController;
export type CompanionFactory = () => CompanionController;
