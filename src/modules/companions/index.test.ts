import assert from 'node:assert/strict';
import test from 'node:test';
import { AdaptiveCompanionController } from './index.ts';
import type { TrackingFrame } from '../../shared/contracts.ts';

const frame = (count: number, time: number): TrackingFrame => ({ frameId: time, capturedAtMs: time, coordinateSpace: 'mirrored-normalized', sourceSize: { width: 1280, height: 720 }, people: Array.from({ length: count }, (_, index) => ({ id: `track-${index}` as `track-${number}`, face: { x: .2 + index * .1, y: .2, width: .08, height: .15 }, center: { x: .24 + index * .1, y: .275 }, confidence: .9, state: 'visible' as const, firstSeenAtMs: 0, lastSeenAtMs: time })) });

test('adaptive NPC policy transitions for 0/1/3/4 visitors with hysteresis', () => {
  const controller = new AdaptiveCompanionController({ transitionDelayMs: 0 });
  assert.equal(controller.update(frame(0, 1), { id: 'living-garden', dayPhase: .5 }, 0).length, 2);
  assert.equal(controller.update(frame(1, 2), { id: 'living-garden', dayPhase: .5 }, 1).length, 1);
  assert.equal(controller.update(frame(3, 3), { id: 'living-garden', dayPhase: .5 }, 1).length, 1);
  const exiting = controller.update(frame(4, 4), { id: 'living-garden', dayPhase: .5 }, 1);
  assert.ok(exiting.length === 0 || exiting.some((npc) => npc.behavior === 'exit'));
  assert.ok(exiting.every((npc) => !frame(4, 4).people.some((person) => person.id === npc.id)));
});

test('disabled controller emits no NPCs', () => {
  const controller = new AdaptiveCompanionController({ enabled: false });
  assert.deepEqual(controller.update(frame(0, 1), { id: 'living-garden', dayPhase: .5 }, 1), []);
});
