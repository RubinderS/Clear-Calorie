import {test, expect} from '../../fixtures/test';
import {seedExerciseGoal} from '../../fixtures/db';

// What the app sends for logs it kept while offline (lib/offline).
const ID = () => `retry-${Math.random().toString(36).slice(2, 12).padEnd(10, '0')}`;
const DAY_MS = 24 * 60 * 60 * 1000;

test('RETRY-01 sending a log again saves it once', async ({api, db, user}) => {
  const metric = await (
    await api.post('/api/body-metrics', {data: {key: 'waist', unit: 'cm'}})
  ).json();
  const requests = [
    {url: '/api/food', data: {name: 'Banana', calories: 105}},
    {url: '/api/weight', data: {weight: 80}},
    {url: '/api/exercise', data: {name: 'Rowing', exerciseSets: [{reps: 10}]}},
    {url: '/api/body-metrics/log', data: {entries: [{metricId: metric.id, value: 90}]}},
  ];
  for (const {url, data} of requests) {
    const headers = {'x-log-id': ID()};
    const first = await api.post(url, {data, headers});
    expect(first.status(), url).toBe(201);
    const second = await api.post(url, {data, headers});
    expect(second.ok(), url).toBe(true);
    const idOf = (body: {id: string} | {id: string}[]) => [body].flat()[0].id;
    expect(idOf(await second.json()), url).toBe(idOf(await first.json()));
  }
  expect(await db.foodLog.count({where: {userId: user.id}})).toBe(1);
  expect(await db.weightLog.count({where: {userId: user.id}})).toBe(1);
  expect(await db.exerciseLog.count({where: {userId: user.id}})).toBe(1);
});

test("RETRY-02 an id can't reach someone else's log", async ({api, apiAs, makeUser}) => {
  const headers = {'x-log-id': ID()};
  await api.post('/api/food', {data: {name: 'Mine', calories: 1}, headers});
  const other = await apiAs(await makeUser());
  const response = await other.post('/api/food', {data: {name: 'Theirs', calories: 2}, headers});
  expect(response.status()).toBe(500);
  expect(await response.text()).not.toContain('Mine');
});

test('RETRY-03 logs keep the day they were made', async ({api, db, user}) => {
  const headers = {'x-log-id': ID(), 'x-log-age': String(DAY_MS)};
  const goal = await seedExerciseGoal(db, user.id, {
    name: 'Squats',
    sets: 3,
    reps: 10,
    createdAt: new Date(Date.now() - 7 * DAY_MS),
  });
  const before = Date.now() - DAY_MS;
  const food = await (
    await api.post('/api/food', {data: {name: 'Soup', calories: 200}, headers})
  ).json();
  expect(Math.abs(Date.parse(food.loggedAt) - before)).toBeLessThan(10_000);

  const tick = await api.post('/api/exercise-goals/log', {data: {goalId: goal.id}, headers});
  expect(tick.status()).toBe(201);
  const saved = await tick.json();
  expect(saved.goalDate).toBe(saved.loggedAt.slice(0, 10));
  expect(Math.abs(Date.parse(saved.loggedAt) - before)).toBeLessThan(10_000);
});
