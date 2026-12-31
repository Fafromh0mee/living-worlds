import type { Box2, FrameSize } from './contracts.ts';

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** Tracking boundary: clip in source space, then mirror exactly once. */
export function toMirroredBox(boxPx: Box2, source: FrameSize): Box2 {
  if (![source.width, source.height].every((n) => Number.isFinite(n) && n > 0)) {
    throw new RangeError('Source dimensions must be finite and positive');
  }
  if (![boxPx.x, boxPx.y, boxPx.width, boxPx.height].every(Number.isFinite)
    || boxPx.width < 0 || boxPx.height < 0) {
    throw new RangeError('Box must be finite with non-negative dimensions');
  }
  const left = clamp(boxPx.x / source.width);
  const right = clamp((boxPx.x + boxPx.width) / source.width);
  const top = clamp(boxPx.y / source.height);
  const bottom = clamp((boxPx.y + boxPx.height) / source.height);
  return { x: 1 - right, y: top, width: right - left, height: bottom - top };
}
