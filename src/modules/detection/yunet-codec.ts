import type { Box2, FaceDetection, FrameSize } from '../../shared/contracts.ts';

export const YUNET_SIZE = 640;
export const YUNET_SHA256 = '8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4';
const STRIDES = [8, 16, 32] as const;
export const YUNET_OUTPUTS = STRIDES.flatMap((stride) =>
  ['cls', 'obj', 'bbox', 'kps'].map((head) => `${head}_${stride}`));

export interface Letterbox {
  readonly source: FrameSize;
  readonly resizedWidth: number;
  readonly resizedHeight: number;
}
export interface HeadTensor { readonly data: Float32Array; readonly dims: readonly number[] }
export interface DecodeOptions { scoreThreshold: number; nmsThreshold: number; topK: number; maxFaces: number }
export const DEFAULT_DECODE: DecodeOptions = { scoreThreshold: .8, nmsThreshold: .3, topK: 5000, maxFaces: 100 };

export function letterboxFor(source: FrameSize): Letterbox {
  if (![source.width, source.height].every((n) => Number.isFinite(n) && n > 0)) {
    throw new RangeError('Invalid source dimensions');
  }
  const scale = Math.min(YUNET_SIZE / source.width, YUNET_SIZE / source.height);
  return { source, resizedWidth: Math.max(1, Math.round(source.width * scale)),
    resizedHeight: Math.max(1, Math.round(source.height * scale)) };
}

/** RGBA from a black-padded 640x640 canvas -> raw BGR float32 NCHW. No mean/scale. */
export function rgbaToBgr(rgba: Uint8ClampedArray | Uint8Array): Float32Array {
  const plane = YUNET_SIZE * YUNET_SIZE;
  if (rgba.length !== plane * 4) throw new RangeError('Expected 640x640 RGBA');
  const tensor = new Float32Array(plane * 3);
  for (let i = 0; i < plane; i++) {
    tensor[i] = rgba[i * 4 + 2];
    tensor[plane + i] = rgba[i * 4 + 1];
    tensor[plane * 2 + i] = rgba[i * 4];
  }
  return tensor;
}

export function intersectionOverUnion(a: Box2, b: Box2): number {
  const intersection = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x))
    * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  const union = a.width * a.height + b.width * b.height - intersection;
  return union > 0 ? intersection / union : 0;
}

export function decodeYuNet(outputs: Readonly<Record<string, HeadTensor>>, transform: Letterbox,
  options: DecodeOptions = DEFAULT_DECODE): readonly FaceDetection[] {
  if (!(options.scoreThreshold > 0 && options.scoreThreshold <= 1)
    || !(options.nmsThreshold >= 0 && options.nmsThreshold <= 1)
    || !Number.isInteger(options.topK) || options.topK < 1
    || !Number.isInteger(options.maxFaces) || options.maxFaces < 1) throw new RangeError('Invalid decoder options');
  const candidates: FaceDetection[] = [];
  const get = (name: string, count: number, channels: number) => {
    const tensor = outputs[name];
    if (!tensor || !(tensor.data instanceof Float32Array) || tensor.dims.length !== 3
      || tensor.dims[0] !== 1 || tensor.dims[1] !== count || tensor.dims[2] !== channels
      || tensor.data.length !== count * channels) throw new Error(`Unsupported YuNet output: ${name}`);
    return tensor.data;
  };
  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  for (const stride of STRIDES) {
    const columns = YUNET_SIZE / stride;
    const count = columns * columns;
    const cls = get(`cls_${stride}`, count, 1);
    const obj = get(`obj_${stride}`, count, 1);
    const bbox = get(`bbox_${stride}`, count, 4);
    const kps = get(`kps_${stride}`, count, 10);
    for (let i = 0; i < count; i++) {
      const confidence = Math.sqrt(clamp(cls[i]) * clamp(obj[i]));
      if (!Number.isFinite(confidence) || confidence < options.scoreThreshold) continue;
      const column = i % columns;
      const row = Math.floor(i / columns);
      const width = Math.exp(bbox[i * 4 + 2]) * stride;
      const height = Math.exp(bbox[i * 4 + 3]) * stride;
      const x = (column + bbox[i * 4]) * stride - width / 2;
      const y = (row + bbox[i * 4 + 1]) * stride - height / 2;
      if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0
        || x >= transform.resizedWidth || y >= transform.resizedHeight || x + width <= 0 || y + height <= 0) continue;
      const names = ['rightEye', 'leftEye', 'nose', 'rightMouth', 'leftMouth'] as const;
      const landmarksPx: NonNullable<FaceDetection['landmarksPx']> = Object.fromEntries(names.map((name, j) =>
        [name, { x: (column + kps[i * 10 + j * 2]) * stride,
          y: (row + kps[i * 10 + j * 2 + 1]) * stride }]));
      if (Object.values(landmarksPx).some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) continue;
      candidates.push({ boxPx: { x, y, width, height }, confidence, landmarksPx });
    }
  }
  candidates.sort((a, b) => b.confidence - a.confidence);
  const kept: FaceDetection[] = [];
  // Match OpenCV's integer-truncated model-space rectangles for NMS.
  const truncated = (box: Box2): Box2 => ({ x: Math.trunc(box.x), y: Math.trunc(box.y),
    width: Math.trunc(box.width), height: Math.trunc(box.height) });
  for (const face of candidates.slice(0, options.topK)) {
    if (kept.some((other) => intersectionOverUnion(truncated(face.boxPx), truncated(other.boxPx)) > options.nmsThreshold)) continue;
    kept.push(face);
    if (kept.length >= options.maxFaces) break;
  }
  const sx = transform.source.width / transform.resizedWidth;
  const sy = transform.source.height / transform.resizedHeight;
  return kept.map((face) => ({ confidence: face.confidence,
    boxPx: { x: face.boxPx.x * sx, y: face.boxPx.y * sy, width: face.boxPx.width * sx, height: face.boxPx.height * sy },
    landmarksPx: Object.fromEntries(Object.entries(face.landmarksPx ?? {}).map(([key, point]) =>
      [key, { x: point.x * sx, y: point.y * sy }])) }));
}
