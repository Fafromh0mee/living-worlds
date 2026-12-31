import assert from 'node:assert/strict';
import test from 'node:test';
import type { DetectionFrame } from '../../shared/contracts.ts';
import { SpatialTracker } from './index.ts';
import type { TrackEvent } from './index.ts';

const frame = (id: number, time: number, boxes: number[][]): DetectionFrame => ({ frameId: id, capturedAtMs: time,
  sourceSize: { width: 1000, height: 1000 }, inferenceMs: 10,
  faces: boxes.map(([x, y = 200, width = 100, height = 100]) => ({ boxPx: { x, y, width, height }, confidence: .9 })) });

test('tracks multiple faces one-to-one despite detection order changes, mirrors once', () => {
  const tracker = new SpatialTracker();
  const a = tracker.update(frame(1, 100, [[50], [450], [850]]));
  assert.equal(a.people.length, 3);
  assert.equal(a.people[0].face.x, .85);
  const b = tracker.update(frame(2, 166, [[840], [60], [460]]));
  assert.deepEqual(b.people.map((p) => p.id), a.people.map((p) => p.id));
  assert.equal(b.people.filter((p) => p.state === 'visible').length, 3);
  assert.equal(new Set(b.people.map((p) => p.id)).size, 3);
});

test('spawn, lost, reacquire, expiry/despawn and new ID after expiry', () => {
  const events: TrackEvent[] = [];
  const tracker = new SpatialTracker({ onLifecycle: (e) => events.push(e) });
  const id = tracker.update(frame(1, 100, [[100]])).people[0].id;
  tracker.update(frame(2, 200, []));
  tracker.advance(250);
  assert.deepEqual(events.map((e) => e.type), ['spawn', 'lost']);
  assert.equal(tracker.update(frame(3, 300, [[110]])).people[0].id, id);
  assert.equal(events.at(-1)?.type, 'reacquired');
  assert.equal(tracker.advance(1050).people.length, 0);
  assert.deepEqual(events.slice(-2).map((e) => e.type), ['lost', 'despawn']);
  const replacement = tracker.update(frame(4, 1100, [[110]])).people[0].id;
  assert.notEqual(replacement, id);
  tracker.reset();
  assert.notEqual(tracker.update(frame(1, 10, [[110]])).people[0].id, replacement);
});

test('position and scale smooth separately; previous snapshots are not mutated', () => {
  const tracker = new SpatialTracker();
  const first = tracker.update(frame(1, 100, [[100, 200, 100, 100]]));
  const second = tracker.update(frame(2, 150, [[150, 200, 200, 200]]));
  assert.ok(second.people[0].center.x < first.people[0].center.x);
  assert.ok(second.people[0].center.x > .75);
  assert.ok(second.people[0].face.width > .1 && second.people[0].face.width < .2);
  assert.equal(first.people[0].face.width, .1);
  assert.equal(first.people[0].lastSeenAtMs, 100);
});

test('stalled inference coasts then expires without new observations', () => {
  const tracker = new SpatialTracker();
  tracker.update(frame(1, 100, [[100]]));
  assert.equal(tracker.advance(300).people[0].state, 'coasting');
  assert.equal(tracker.advance(850).people.length, 0);
});

test('capacity and association are bounded; zero-area/invalid detections are discarded', () => {
  const tracker = new SpatialTracker({ maxPeople: 2 });
  const a = tracker.update(frame(1, 100, [[100], [500], [800], [0, 0, 0, 10], [NaN]]));
  assert.equal(a.people.length, 2);
  const b = tracker.update(frame(2, 166, [[110]]));
  assert.equal(b.people.filter((p) => p.state === 'visible').length, 1);
  assert.equal(b.people.filter((p) => p.state === 'coasting').length, 1);
});

test('rejects stale frames and backwards clocks; resolution changes clear old tracks', () => {
  const tracker = new SpatialTracker();
  const a = tracker.update(frame(10, 100, [[100]]));
  assert.throws(() => tracker.update(frame(10, 150, [])), /Stale/);
  assert.throws(() => tracker.update(frame(11, 90, [])), /Stale/);
  assert.throws(() => tracker.advance(90), /monotonic/);
  const b = tracker.update({ ...frame(11, 200, [[100]]), sourceSize: { width: 500, height: 500 } });
  assert.notEqual(b.people[0].id, a.people[0].id);
});
