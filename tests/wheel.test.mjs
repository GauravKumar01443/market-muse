import test from 'node:test';
import assert from 'node:assert/strict';
import { steppedWheel } from '../src/wheel.js';

const e = (timeStamp, wheelDeltaY, more) => ({
  timeStamp,
  wheelDeltaY,
  deltaX: 0,
  deltaMode: 0,
  ...more,
});

test('a mouse wheel is eased', () => {
  const step = steppedWheel();
  assert.deepEqual([e(0, -120), e(50, -240), e(900, 120)].map(step), [true, true, true]);
  assert.equal(step(e(2000, undefined, { deltaMode: 1 })), true, 'Firefox reports lines');
});
test('a trackpad gesture stays native, also when one movement looks like a step', () => {
  const step = steppedWheel();
  assert.deepEqual([e(0, -3), e(16, -120), e(32, -87), e(48, -240)].map(step), [
    false,
    false,
    false,
    false,
  ]);
  assert.equal(step(e(2000, -120)), true, 'a wheel used later is eased again');
});
