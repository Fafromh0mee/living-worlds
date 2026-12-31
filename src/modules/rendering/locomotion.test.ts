import assert from 'node:assert/strict';
import test from 'node:test';
import { decideLocomotion, VISITOR_FACING_YAW } from './locomotion.ts';

test('visitor facing remains front-facing regardless of movement direction', () => {
  assert.equal(VISITOR_FACING_YAW, 0);
});

test('stationary jitter stays idle and slow motion needs confirmation', () => {
  let result = decideLocomotion('idle', 'idle', 0, 0, .04, 500);
  assert.equal(result.state, 'idle');
  result = decideLocomotion('idle', 'idle', 0, 0, .2, 100);
  assert.equal(result.state, 'idle');
  result = decideLocomotion('idle', result.candidate, result.candidateSinceMs, 0, .2, 250);
  assert.equal(result.state, 'walk');
});

test('walk hysteresis prevents reversal chatter and permits eventual stop', () => {
  let result = decideLocomotion('walk', 'walk', 0, 0, .1, 300);
  assert.equal(result.state, 'walk');
  result = decideLocomotion('walk', 'walk', 0, 0, .02, 400);
  assert.equal(result.state, 'walk');
  result = decideLocomotion('walk', result.candidate, result.candidateSinceMs, 0, .02, 550);
  assert.equal(result.state, 'idle');
});

test('fast movement transitions only after confirmation', () => {
  let result = decideLocomotion('idle', 'idle', 0, 0, 2, 100);
  assert.equal(result.transitioned, false);
  result = decideLocomotion('idle', result.candidate, result.candidateSinceMs, 0, 2, 350);
  assert.equal(result.state, 'walk');
  assert.equal(result.transitioned, true);
});
