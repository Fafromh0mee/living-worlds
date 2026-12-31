import type { CameraFrame, DetectionFrame, TrackingFrame } from '../shared/contracts.ts';
import { toMirroredBox } from '../shared/coordinates.ts';

/** A diagnostic 2D overlay, independent of Claude's Three.js renderer. */
export class VisionDebugSurface {
  private readonly canvas: HTMLCanvasElement;
  private readonly pixels: HTMLCanvasElement;
  private detections: DetectionFrame | null = null;
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.pixels = document.createElement('canvas');
  }
  capture(frame: CameraFrame) {
    const { width, height } = frame.sourceSize;
    if (this.pixels.width !== width || this.pixels.height !== height) {
      this.pixels.width = this.canvas.width = width;
      this.pixels.height = this.canvas.height = height;
    }
    const ctx = this.pixels.getContext('2d');
    if (!ctx) throw new Error('Debug canvas is unavailable');
    ctx.save();
    ctx.translate(width, 0); ctx.scale(-1, 1);
    ctx.drawImage(frame.bitmap, 0, 0, width, height);
    ctx.restore();
  }
  setDetections(frame: DetectionFrame) { this.detections = frame; }
  paint(tracking: TrackingFrame) {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    const { width, height } = this.canvas;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(this.pixels, 0, 0, width, height);
    ctx.lineWidth = Math.max(1, width / 500);
    ctx.font = `${Math.max(14, width / 65)}px monospace`;
    // Blue dashed: raw detections. Solid green / dashed amber: smoothed tracks.
    ctx.strokeStyle = '#6acaff'; ctx.setLineDash([4, 5]);
    if (this.detections) for (const face of this.detections.faces) {
      const box = toMirroredBox(face.boxPx, this.detections.sourceSize);
      ctx.strokeRect(box.x * width, box.y * height, box.width * width, box.height * height);
    }
    for (const person of tracking.people) {
      const box = person.face;
      ctx.strokeStyle = person.state === 'visible' ? '#b7ff91' : '#ffd275';
      ctx.fillStyle = ctx.strokeStyle;
      ctx.setLineDash(person.state === 'visible' ? [] : [8, 5]);
      ctx.strokeRect(box.x * width, box.y * height, box.width * width, box.height * height);
      ctx.fillText(`${person.id} ${person.state}`, box.x * width, Math.max(18, box.y * height - 5));
    }
    ctx.setLineDash([]);
  }
  clear() {
    this.detections = null;
    this.pixels.width = this.pixels.height = 1;
    this.canvas.getContext('2d')?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}
