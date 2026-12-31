import type { Box2, DetectionFrame, FrameSize, TrackId, TrackedPerson, Tracker, TrackingFrame } from '../../shared/contracts.ts';
import { toMirroredBox } from '../../shared/coordinates.ts';
import { intersectionOverUnion } from '../detection/yunet-codec.ts';

export interface TrackEvent { readonly type: 'spawn' | 'lost' | 'reacquired' | 'despawn'; readonly id: TrackId; readonly atMs: number }
export interface TrackerOptions {
  maxPeople?: number; coastMs?: number; visibleGraceMs?: number;
  positionTauMs?: number; scaleTauMs?: number; maxDistance?: number;
  sourceSize?: FrameSize; onLifecycle?: (event: TrackEvent) => void;
}
interface MutableTrack { person: TrackedPerson; raw: Box2; vx: number; vy: number }
let nextId = 0; // Page-session scoped, including multiple tracker instances and resets.
const center = (b: Box2) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

export class SpatialTracker implements Tracker {
  private tracks: MutableTrack[] = [];
  private frameId = -1;
  private capturedAtMs = 0;
  private clockMs = 0;
  private sourceSize: FrameSize;
  private readonly options: Required<Omit<TrackerOptions, 'sourceSize' | 'onLifecycle'>>;
  private readonly onLifecycle?: TrackerOptions['onLifecycle'];

  constructor(options: TrackerOptions = {}) {
    this.options = { maxPeople: 6, coastMs: 750, visibleGraceMs: 200,
      positionTauMs: 80, scaleTauMs: 160, maxDistance: .25, ...options };
    for (const [key, value] of Object.entries(this.options)) {
      if (typeof value === 'number' && (!Number.isFinite(value) || value <= 0)) throw new RangeError(`Invalid tracker ${key}`);
    }
    if (!Number.isInteger(this.options.maxPeople) || this.options.visibleGraceMs > this.options.coastMs) throw new RangeError('Invalid track capacity or timing');
    this.sourceSize = options.sourceSize ?? { width: 640, height: 480 };
    this.onLifecycle = options.onLifecycle;
  }
  private emit(type: TrackEvent['type'], track: MutableTrack, atMs: number) {
    this.onLifecycle?.({ type, id: track.person.id, atMs });
  }
  private expire(nowMs: number, markLost: boolean) {
    this.tracks = this.tracks.filter((track) => {
      if (nowMs - track.person.lastSeenAtMs >= this.options.coastMs) {
        if (track.person.state === 'visible') this.emit('lost', track, nowMs);
        this.emit('despawn', track, nowMs);
        return false;
      }
      if (markLost && track.person.state === 'visible' && nowMs - track.person.lastSeenAtMs >= this.options.visibleGraceMs) {
        track.person = { ...track.person, state: 'coasting' };
        this.emit('lost', track, nowMs);
      }
      return true;
    });
  }
  update(frame: DetectionFrame): TrackingFrame {
    if (!Number.isInteger(frame.frameId) || frame.frameId <= this.frameId
      || !Number.isFinite(frame.capturedAtMs) || frame.capturedAtMs < this.capturedAtMs) {
      throw new RangeError('Stale or invalid detection frame');
    }
    if (![frame.sourceSize.width, frame.sourceSize.height].every((n) => Number.isFinite(n) && n > 0)) throw new RangeError('Invalid source size');
    if (frame.sourceSize.width !== this.sourceSize.width || frame.sourceSize.height !== this.sourceSize.height) this.clear(frame.capturedAtMs);
    this.frameId = frame.frameId;
    this.capturedAtMs = frame.capturedAtMs;
    this.clockMs = Math.max(this.clockMs, frame.capturedAtMs);
    this.sourceSize = { ...frame.sourceSize };
    this.expire(frame.capturedAtMs, false);
    const observations = frame.faces.filter((face) => Number.isFinite(face.confidence) && face.confidence >= 0 && face.confidence <= 1)
      .flatMap((face) => {
        try {
          const box = toMirroredBox(face.boxPx, frame.sourceSize);
          return box.width > 0 && box.height > 0 ? [{ box, confidence: face.confidence }] : [];
        } catch { return []; }
      }).sort((a, b) => b.confidence - a.confidence);
    const edges: { t: number; o: number; cost: number }[] = [];
    this.tracks.forEach((track, t) => observations.forEach((observation, o) => {
      const before = center(track.raw);
      const after = center(observation.box);
      const dt = Math.min(this.options.coastMs, frame.capturedAtMs - track.person.lastSeenAtMs);
      const predicted = { x: before.x + track.vx * dt, y: before.y + track.vy * dt };
      const distance = Math.hypot(predicted.x - after.x, predicted.y - after.y);
      const ratio = Math.max(observation.box.width / track.raw.width, track.raw.width / observation.box.width,
        observation.box.height / track.raw.height, track.raw.height / observation.box.height);
      if (distance <= this.options.maxDistance && ratio <= 3) edges.push({ t, o,
        cost: distance + .12 * (1 - intersectionOverUnion(track.raw, observation.box)) });
    }));
    edges.sort((a, b) => a.cost - b.cost);
    const matchedTracks = new Set<number>();
    const matchedObservations = new Set<number>();
    for (const { t, o } of edges) {
      if (matchedTracks.has(t) || matchedObservations.has(o)) continue;
      matchedTracks.add(t); matchedObservations.add(o);
      const track = this.tracks[t];
      const observation = observations[o];
      const dt = Math.max(1, frame.capturedAtMs - track.person.lastSeenAtMs);
      const oldCenter = center(track.raw);
      const newCenter = center(observation.box);
      track.vx = Math.max(-.002, Math.min(.002, .5 * track.vx + .5 * (newCenter.x - oldCenter.x) / dt));
      track.vy = Math.max(-.002, Math.min(.002, .5 * track.vy + .5 * (newCenter.y - oldCenter.y) / dt));
      const alpha = 1 - Math.exp(-dt / this.options.positionTauMs);
      const scaleAlpha = 1 - Math.exp(-dt / this.options.scaleTauMs);
      const previous = track.person;
      const width = previous.face.width + scaleAlpha * (observation.box.width - previous.face.width);
      const height = previous.face.height + scaleAlpha * (observation.box.height - previous.face.height);
      const x = Math.max(0, Math.min(1 - width, previous.center.x + alpha * (newCenter.x - previous.center.x) - width / 2));
      const y = Math.max(0, Math.min(1 - height, previous.center.y + alpha * (newCenter.y - previous.center.y) - height / 2));
      const face = { x, y, width, height };
      track.person = { ...previous, face, center: center(face), confidence: observation.confidence,
        state: 'visible', lastSeenAtMs: frame.capturedAtMs };
      track.raw = observation.box;
      if (previous.state === 'coasting') this.emit('reacquired', track, frame.capturedAtMs);
    }
    this.tracks.forEach((track, i) => {
      if (!matchedTracks.has(i) && track.person.state === 'visible') {
        track.person = { ...track.person, state: 'coasting' };
        this.emit('lost', track, frame.capturedAtMs);
      }
    });
    observations.forEach((observation, i) => {
      if (matchedObservations.has(i) || this.tracks.length >= this.options.maxPeople) return;
      const track: MutableTrack = { raw: observation.box, vx: 0, vy: 0, person: {
        id: `track-${++nextId}`, face: observation.box, center: center(observation.box), confidence: observation.confidence,
        state: 'visible', firstSeenAtMs: frame.capturedAtMs, lastSeenAtMs: frame.capturedAtMs } };
      this.tracks.push(track);
      this.emit('spawn', track, frame.capturedAtMs);
    });
    this.expire(this.clockMs, true);
    return this.snapshot();
  }
  advance(nowMs: number): TrackingFrame {
    if (!Number.isFinite(nowMs) || nowMs < this.clockMs) throw new RangeError('Tracker clock must be monotonic');
    this.clockMs = nowMs;
    this.expire(nowMs, true);
    return this.snapshot();
  }
  private snapshot(): TrackingFrame {
    return { frameId: this.frameId, capturedAtMs: this.capturedAtMs, sourceSize: { ...this.sourceSize },
      coordinateSpace: 'mirrored-normalized', people: this.tracks.map(({ person }) =>
        ({ ...person, face: { ...person.face }, center: { ...person.center } })) };
  }
  private clear(atMs: number) {
    for (const track of this.tracks) this.emit('despawn', track, atMs);
    this.tracks = [];
  }
  reset() { this.clear(this.clockMs); this.frameId = -1; this.capturedAtMs = 0; this.clockMs = 0; }
}
