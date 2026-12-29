import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ticksUpTo} from './chart-axis';

test('ticks are round, start at zero and reach the maximum', () => {
  assert.deepEqual(ticksUpTo(2200), [0, 600, 1200, 1800, 2400]);
  assert.deepEqual(ticksUpTo(2000), [0, 500, 1000, 1500, 2000]);
  assert.deepEqual(ticksUpTo(160), [0, 40, 80, 120, 160]);
  assert.deepEqual(ticksUpTo(0), [0, 0.25, 0.5, 0.75, 1]);
  for (const max of [1, 7, 99, 151, 1234.5, 2201, 9999, 40001]) {
    assert.ok(ticksUpTo(max).at(-1)! >= max, String(max));
  }
});
