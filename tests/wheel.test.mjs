import test from 'node:test';
import assert from 'node:assert/strict';
import { wheelKind } from '../src/wheel.js';

const e = (timeStamp, deltaY, wheelDeltaY, more) => ({
  timeStamp,
  deltaY,
  wheelDeltaY,
  deltaX: 0,
  deltaMode: 0,
  ...more,
});

test('a mouse wheel is recognised on Windows, on a Mac and in Firefox', () => {
  assert.equal(wheelKind()(e(0, 100, -120)), true);
  assert.equal(wheelKind()(e(0, 4.000244140625, -12)), true);
  assert.equal(wheelKind()(e(0, 12.000732421875, -36)), true);
  assert.equal(wheelKind()(e(0, 3, undefined, { deltaMode: 1 })), true);
});
test('a trackpad stays a trackpad for the whole gesture', () => {
  const kind = wheelKind();
  assert.deepEqual([e(0, 1, -3), e(16, 40, -120), e(32, 29, -87), e(48, 80, -240)].map(kind), [
    false,
    false,
    false,
    false,
  ]);
  assert.equal(kind(e(2000, 100, -120)), true, 'a wheel used later is recognised');
});
