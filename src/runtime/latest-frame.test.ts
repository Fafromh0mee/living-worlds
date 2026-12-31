import assert from 'node:assert/strict';
import test from 'node:test';
import { LatestFrameScheduler } from './latest-frame.ts';

test('slow inference has one in-flight task and never queues old ticks', async () => {
  const scheduler = new LatestFrameScheduler(15);
  let complete!: () => void;
  let calls = 0;
  const slow = new Promise<void>((resolve) => { complete = resolve; });
  scheduler.tick(0, async () => { calls++; await slow; });
  await Promise.resolve();
  for (const time of [70, 140, 210, 280]) assert.equal(scheduler.tick(time, async () => { calls++; }), false);
  assert.equal(calls, 1); assert.equal(scheduler.skippedBusyTicks, 4);
  complete(); await scheduler.drain();
  assert.equal(calls, 1);
  scheduler.tick(350, async () => { calls++; });
  await scheduler.drain(); assert.equal(calls, 2);
});

test('cadence skips early ticks and stop prevents new work', async () => {
  const scheduler = new LatestFrameScheduler(10);
  scheduler.tick(0, async () => {}); await scheduler.drain();
  assert.equal(scheduler.tick(99, async () => {}), false);
  assert.equal(scheduler.tick(100, async () => {}), true);
  await scheduler.drain(); scheduler.stop();
  assert.equal(scheduler.tick(200, async () => {}), false);
});
