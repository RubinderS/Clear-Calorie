import assert from 'node:assert/strict';
import {test} from 'node:test';
import {exerciseTakeaway, formatDaysAgo, goalTakeaway} from './week-summary';

const today = '2026-12-29';
const days = [
  {date: '2026-12-26', value: 2200},
  {date: '2026-12-27', value: 2201},
  {date: '2026-12-28', value: 1500},
  {date: today, value: 300},
];

test('a limit is met at or under the goal, a target at or over it, before today', () => {
  assert.equal(
    goalTakeaway(days, {today, goal: 2200, unit: 'kcal', kind: 'limit'}),
    'Within your 2,200 kcal goal on 2 of 3 logged days',
  );
  assert.equal(
    goalTakeaway(days, {today, goal: 2201, unit: 'g', kind: 'target'}),
    'Reached your 2,201 g goal on 1 of 3 logged days',
  );
  assert.equal(
    goalTakeaway(days.slice(2), {today, goal: 2200, unit: 'kcal', kind: 'limit'}),
    'Within your 2,200 kcal goal on 1 of 1 logged day',
  );
});

test('only today logged says nothing about goals', () => {
  assert.equal(
    goalTakeaway(days.slice(3), {today, goal: 2200, unit: 'kcal', kind: 'limit'}),
    'No full day logged yet this week',
  );
});

test('exercise counts what was due, with extras apart', () => {
  assert.equal(
    exerciseTakeaway([
      {done: 2, missed: 1, extra: 0},
      {done: 1, missed: 0, extra: 2},
    ]),
    '3 of 4 planned exercises done, plus 2 extra',
  );
  assert.equal(exerciseTakeaway([{done: 1, missed: 0, extra: 0}]), '1 of 1 planned exercise done');
  assert.equal(exerciseTakeaway([{done: 0, missed: 0, extra: 1}]), '1 extra exercise done');
  assert.equal(
    exerciseTakeaway([{done: 0, missed: 0, extra: 0}]),
    'Nothing done or missed yet this week',
  );
});

test('days ago turn into weeks from a fortnight', () => {
  assert.deepEqual([0, 1, 2, 13, 14, 50].map(formatDaysAgo), [
    'today',
    'yesterday',
    '2 days ago',
    '13 days ago',
    '2 weeks ago',
    '7 weeks ago',
  ]);
});
