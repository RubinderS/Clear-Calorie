import assert from 'node:assert/strict';
import {test} from 'node:test';
import {dayWindows} from './body-metrics';
import {combinedWeeks, expectedWeeklyChange} from './combined-trend';
import {foodWeeklyAverages} from './food-trend';

const at = (date: string, value: number) => ({date, value});

test('day windows run back from yesterday, seven days each', () => {
  assert.deepEqual(dayWindows('2026-10-19', 3), [
    {start: '2026-10-12', end: '2026-10-18'},
    {start: '2026-10-05', end: '2026-10-11'},
    {start: '2026-09-28', end: '2026-10-04'},
  ]);
});

test('expected weekly change converts the daily balance at 7700 kcal per kg', () => {
  assert.equal(expectedWeeklyChange(1900, 2450), -0.5);
  assert.equal(expectedWeeklyChange(2550, 2000), 0.5);
  assert.equal(expectedWeeklyChange(2000, 2000), 0);
});

test('combined weeks line up calories and weight on the same days', () => {
  const calories = [
    at('2026-10-19', 5000), // today, still being logged
    at('2026-10-18', 1200),
    at('2026-10-18', 800), // that day: 2000
    at('2026-10-12', 1800), // first day of the newest window
    at('2026-10-11', 2200), // last day of the window before
    at('2026-09-27', 2600),
  ];
  const weights = [
    at('2026-10-19', 70), // today, left out like today's food
    at('2026-10-18', 80),
    at('2026-10-13', 81),
    at('2026-10-11', 82),
    // 2026-09-28 to 10-04 has no weigh-ins
    at('2026-09-27', 84),
  ];
  const weeks = combinedWeeks({
    calories,
    weights,
    metrics: {waist: [at('2026-10-15', 90), at('2026-10-14', 91)]},
    today: '2026-10-19',
    maintenance: 2450,
    weeks: 5,
  });

  assert.deepEqual(weeks, [
    {
      start: '2026-10-12',
      end: '2026-10-18',
      calories: 1900,
      foodDays: 2,
      weight: 80.5,
      weighIns: 2,
      expectedChange: -0.5,
      weightChange: -1.5,
      metrics: {waist: 90.5},
    },
    {
      start: '2026-10-05',
      end: '2026-10-11',
      calories: 2200,
      foodDays: 1,
      weight: 82,
      weighIns: 1,
      expectedChange: expectedWeeklyChange(2200, 2450),
      // The week before has no weigh-ins, so there's no change to show.
      weightChange: null,
      metrics: {waist: null},
    },
    {
      start: '2026-09-28',
      end: '2026-10-04',
      calories: null,
      foodDays: 0,
      weight: null,
      weighIns: 0,
      expectedChange: null,
      weightChange: null,
      metrics: {waist: null},
    },
    {
      start: '2026-09-21',
      end: '2026-09-27',
      calories: 2600,
      foodDays: 1,
      weight: 84,
      weighIns: 1,
      expectedChange: expectedWeeklyChange(2600, 2450),
      weightChange: null,
      metrics: {waist: null},
    },
    // 2026-09-14 to 20 and older: nothing logged, left out.
  ]);

  // Calories match the food log's own trend week for week.
  const food = foodWeeklyAverages(
    calories.map(({date, value}) => ({
      date,
      calories: value,
      protein: 0,
      carbs: 0,
      fat: 0,
      saturatedFat: 0,
    })),
    '2026-10-19',
    5,
  );
  assert.deepEqual(
    weeks.map(({start, calories}) => ({start, calories})),
    food.map(({start, avg}) => ({start, calories: avg?.calories ?? null})),
  );
});

test('combined weeks without maintenance or data', () => {
  const [week] = combinedWeeks({
    calories: [at('2026-10-18', 2000)],
    weights: [],
    today: '2026-10-19',
  });
  assert.equal(week.expectedChange, null);
  assert.equal(week.weight, null);
  assert.deepEqual(combinedWeeks({calories: [], weights: [], today: '2026-10-19'}), []);
});
