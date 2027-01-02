import type {Locator, Page} from '@playwright/test';
import {test, expect} from '../../fixtures/test';
import {signInOrThrow} from '../../fixtures/auth';
import {seedExercise, seedExerciseGoal, seedFood, seedWeight} from '../../fixtures/db';
import {chartLabel, daysAgoIn, noonDaysAgo, todayIn} from '../../fixtures/dates';
import {
  calorieSummary,
  card,
  dialog,
  exerciseProgress,
  nutrientBar,
  openQuickLog,
  weekChart,
} from '../../fixtures/ui';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Hovers a chart's day column and returns its tooltip. */
async function hoverDay(page: Page, chartCard: Locator, label: string) {
  // Mouse coordinates are viewport-relative, so the chart must be on screen.
  await chartCard.scrollIntoViewIfNeeded();
  const tick = chartCard
    .locator('.recharts-cartesian-axis-tick-value')
    .filter({hasText: label});
  const tickBox = await tick.boundingBox();
  const surface = await chartCard.locator('svg.recharts-surface').first().boundingBox();
  if (!tickBox || !surface) throw new Error(`No chart column for ${label}`);
  await page.mouse.move(tickBox.x + tickBox.width / 2, surface.y + surface.height / 2, {
    steps: 2,
  });
  return chartCard.locator('.recharts-tooltip-wrapper');
}

test('DSH-01 empty state for a new user', async ({authedPage: page}) => {
  await page.goto('/dashboard');

  const calories = calorieSummary(page);
  await expect(calories.remaining).toHaveText('2,000');
  await expect(calories.caption).toHaveText('kcal left');
  await expect(calories.amount).toHaveText('0 of 2,000 kcal eaten');

  await expect(exerciseProgress(page)).toHaveCount(0);
  const workout = card(page, "Today's workout");
  await expect(workout).toContainText('No plan yet');
  await expect(workout.getByRole('link', {name: 'Plan workouts'})).toHaveAttribute(
    'href',
    '/exercise?plan',
  );

  for (const [label, goal] of [
    ['Protein', 150],
    ['Carbs', 250],
    ['Fat', 70],
    ['Saturated fat', 20],
  ] as const) {
    const bar = nutrientBar(page, label);
    await expect(bar.amount).toHaveText(`0 of ${goal} g`);
    await expect(bar.status).toHaveCount(0);
  }

  for (const [view, message] of [
    ['Calories', 'No food logged this week'],
    ['Protein', 'No food logged this week'],
    ['Exercise', 'No exercise planned or logged this week'],
    ['Weight', 'Not weighed yet'],
  ] as const) {
    const week = await weekChart(page, view);
    await expect(week).toContainText(message);
    await expect(week.locator('svg.recharts-surface')).toHaveCount(0);
  }
});

test('DSH-02 totals come from today’s food, not exercise', async ({
  authedPage: page,
  db,
  user,
}) => {
  await seedFood(db, user.id, {calories: 500, protein: 30, carbs: 40, fat: 20, saturatedFat: 5});
  await seedExercise(db, user.id);
  await page.goto('/dashboard');

  const calories = calorieSummary(page);
  await expect(calories.remaining).toHaveText('1,500');
  await expect(calories.amount).toHaveText('500 of 2,000 kcal eaten');
  // Logged exercise doesn't change the calorie target; it's already in the goal.

  await expect(nutrientBar(page, 'Protein').amount).toHaveText('30 of 150 g');
  await expect(nutrientBar(page, 'Carbs').amount).toHaveText('40 of 250 g');
  await expect(nutrientBar(page, 'Fat').amount).toHaveText('20 of 70 g');
  await expect(nutrientBar(page, 'Saturated fat').amount).toHaveText('5 of 20 g');
});

test('DSH-03 going over a limit is flagged, reaching protein is not', async ({authedPage: page, db, user}) => {
  await seedFood(db, user.id, {calories: 2500, protein: 200, fat: 80, saturatedFat: 25});
  await page.goto('/dashboard');

  const calories = calorieSummary(page);
  await expect(calories.remaining).toHaveText('500');
  await expect(calories.caption).toHaveText('kcal over goal');
  await expect(calories.remaining).toHaveClass(/text-red-600/);

  const protein = nutrientBar(page, 'Protein');
  await expect(protein.amount).toHaveText('200 of 150 g');
  await expect(protein.status).toHaveText('Goal reached');
  await expect(protein.status).not.toHaveClass(/text-red/);
  await expect(nutrientBar(page, 'Fat').status).toHaveText('10 g over');
  await expect(nutrientBar(page, 'Fat').status).toHaveClass(/text-red-600/);
  await expect(nutrientBar(page, 'Saturated fat').status).toHaveText('5 g over');
  await expect(nutrientBar(page, 'Carbs').status).toHaveCount(0);
});

test('DSH-04 decimal totals have no float artifacts', async ({
  authedPage: page,
  db,
  user,
}) => {
  await seedFood(db, user.id, {calories: 0.1, protein: 0.1});
  await seedFood(db, user.id, {calories: 0.2, protein: 0.2});
  await page.goto('/dashboard');
  await expect(nutrientBar(page, 'Protein').amount).toHaveText('0.3 of 150 g');
  await expect(calorieSummary(page).remaining).toHaveText('1,999.7');
  await expect(calorieSummary(page).amount).toHaveText('0.3 of 2,000 kcal eaten');
});

test('DSH-04b amounts round to one decimal place', async ({
  authedPage: page,
  db,
  user,
}) => {
  await seedFood(db, user.id, {calories: 100.25, protein: 10.04});
  await page.goto('/dashboard');
  await expect(calorieSummary(page).amount).toHaveText('100.3 of 2,000 kcal eaten');
  await expect(calorieSummary(page).remaining).toHaveText('1,899.8');
  await expect(nutrientBar(page, 'Protein').amount).toHaveText('10 of 150 g');
});

test('DSH-05 custom goals are used', async ({page, makeUser, db}) => {
  const user = await makeUser({goals: {calorieGoal: 1800, proteinGoal: 100}});
  await seedFood(db, user.id, {calories: 300});
  await signInOrThrow(page.context().request, user.email, user.password);
  await page.goto('/dashboard');
  await expect(calorieSummary(page).amount).toHaveText('300 of 1,800 kcal eaten');
  await expect(nutrientBar(page, 'Protein').amount).toHaveText('0 of 100 g');
});

test('DSH-06 yesterday counts in the week, not today', async ({
  authedPage: page,
  db,
  user,
}) => {
  await seedFood(db, user.id, {calories: 900, protein: 45, loggedAt: noonDaysAgo(1)});
  await page.goto('/dashboard');

  await expect(calorieSummary(page).amount).toHaveText('0 of 2,000 kcal eaten');

  const caloriesChart = await weekChart(page, 'Calories');
  await expect(caloriesChart).toContainText('Within your 2,000 kcal goal on 1 of 1 logged day');
  await expect(caloriesChart.locator('.recharts-reference-line')).toContainText('Goal');
  // Inside the chart, though every bar is well under it.
  const goalLine = (await caloriesChart.locator('.recharts-reference-line-line').boundingBox())!;
  const plot = (await caloriesChart.locator('svg.recharts-surface').first().boundingBox())!;
  expect(goalLine.y).toBeGreaterThan(plot.y);
  expect(goalLine.y).toBeLessThan(plot.y + plot.height / 2);
  // One day isn't an average.
  await expect(caloriesChart).not.toContainText('7-day avg');
  const labels = caloriesChart.locator('.recharts-xAxis .recharts-cartesian-axis-tick-value');
  await expect(labels).toHaveText(
    [6, 5, 4, 3, 2, 1, 0].map((days) => chartLabel(daysAgoIn(days))),
  );
  const tooltip = await hoverDay(page, caloriesChart, chartLabel(daysAgoIn(1)));
  await expect(tooltip).toContainText('Calories : 900 kcal');

  const proteinTooltip = await hoverDay(
    page,
    await weekChart(page, 'Protein'),
    chartLabel(daysAgoIn(1)),
  );
  await expect(proteinTooltip).toContainText('Protein : 45 g');
});

test('DSH-06b the weekly chart shows intake, not net of exercise', async ({
  authedPage: page,
  db,
  user,
}) => {
  await seedFood(db, user.id, {calories: 1000, loggedAt: noonDaysAgo(2)});
  await seedExercise(db, user.id, {loggedAt: noonDaysAgo(2)});
  await page.goto('/dashboard');
  const tooltip = await hoverDay(
    page,
    await weekChart(page, 'Calories'),
    chartLabel(daysAgoIn(2)),
  );
  await expect(tooltip).toContainText('Calories : 1000 kcal');
});

test('DSH-07 the workout card counts ticked planned exercises', async ({
  authedPage: page,
  db,
  user,
}) => {
  const [first] = await Promise.all([
    seedExerciseGoal(db, user.id, {name: 'A'}),
    seedExerciseGoal(db, user.id, {name: 'B'}),
    seedExerciseGoal(db, user.id, {name: 'C'}),
  ]);
  await seedExercise(db, user.id, {name: 'A', exerciseGoalId: first.id, goalDate: todayIn()});
  await page.goto('/dashboard');

  const exercise = exerciseProgress(page);
  await expect(exercise).toHaveAttribute('aria-valuenow', '1');
  await expect(exercise).toHaveAttribute('aria-valuemax', '3');
  const workout = card(page, "Today's workout");
  await expect(workout).toContainText('1 of 3 exercises done');
  await workout.getByRole('link', {name: 'Continue workout'}).click();
  await expect(page).toHaveURL('/exercise');
});

test('DSH-07b the workout card follows the day', async ({authedPage: page, db, user}) => {
  const workout = card(page, "Today's workout");
  const weekday = new Date().getUTCDay();

  // Planned, but only on another day.
  await seedExerciseGoal(db, user.id, {name: 'Later', days: [(weekday + 1) % 7]});
  await page.goto('/dashboard');
  await expect(workout).toContainText('Rest day');
  await expect(workout.getByRole('link', {name: 'Open exercise'})).toBeVisible();

  const goal = await seedExerciseGoal(db, user.id, {name: 'Today'});
  await page.reload();
  await expect(workout.getByRole('link', {name: 'Start workout'})).toBeVisible();

  await seedExercise(db, user.id, {name: 'Today', exerciseGoalId: goal.id, goalDate: todayIn()});
  await page.reload();
  await expect(workout).toContainText('1 of 1 exercise done');
  await expect(workout.getByRole('link', {name: 'View workout'})).toBeVisible();
});

test('DSH-08 exercise chart: done, missed, extra and rest days', async ({
  authedPage: page,
  db,
  user,
}) => {
  const createdAt = new Date(Date.now() - 3 * DAY_MS);
  const goal = await seedExerciseGoal(db, user.id, {name: 'Plank', createdAt});
  await seedExerciseGoal(db, user.id, {name: 'Squat', createdAt});
  await seedExercise(db, user.id, {name: 'Plank', exerciseGoalId: goal.id, goalDate: todayIn()});
  await seedExercise(db, user.id, {name: 'Walk'});
  await page.goto('/dashboard');

  const chart = await weekChart(page, 'Exercise');
  await expect(chart.getByRole('list', {name: 'Legend'}).getByRole('listitem')).toHaveText([
    'Done',
    'Left today',
    'Missed',
    'Extra',
  ]);
  // Three days of two missed, and today's one done; what's left today isn't missed.
  await expect(chart).toContainText('1 of 7 planned exercises done, plus 1 extra');

  let tooltip = await hoverDay(page, chart, chartLabel(todayIn()));
  await expect(tooltip).toContainText('Today');
  await expect(tooltip).toContainText('1 of 2 planned done (50%)');
  await expect(tooltip).toContainText('1 left');
  await expect(tooltip).not.toContainText('missed');
  await expect(tooltip).toContainText('1 extra');

  tooltip = await hoverDay(page, chart, chartLabel(daysAgoIn(1)));
  await expect(tooltip).toContainText(chartLabel(daysAgoIn(1)));
  await expect(tooltip).toContainText('0 of 2 planned done (0%)');
  await expect(tooltip).toContainText('2 missed');

  // Before the goals existed.
  tooltip = await hoverDay(page, chart, chartLabel(daysAgoIn(5)));
  await expect(tooltip).toContainText('Rest day');
});

test('DSH-09 frozen plan history survives deleted goals', async ({
  authedPage: page,
  db,
  user,
}) => {
  await db.exercisePlanDay.create({
    data: {userId: user.id, date: daysAgoIn(2), plannedCount: 2},
  });
  await page.goto('/dashboard');
  const chart = await weekChart(page, 'Exercise');
  const tooltip = await hoverDay(page, chart, chartLabel(daysAgoIn(2)));
  await expect(tooltip).toContainText('0 of 2 planned done (0%)');
  await expect(tooltip).toContainText('2 missed');
});

test('DSH-10 weight chart shows the latest seven entries', async ({
  authedPage: page,
  db,
  user,
}) => {
  for (let days = 8; days >= 0; days--) {
    await seedWeight(db, user.id, {weight: 80 - days / 2, loggedAt: noonDaysAgo(days)});
  }
  await page.goto('/dashboard');
  const chart = await weekChart(page, 'Weight');
  await expect(chart).toContainText('Last weighed today: 80 kg');
  await expect(chart.locator('.recharts-area-dots circle')).toHaveCount(7);
  await expect(chart.locator('.recharts-xAxis .recharts-cartesian-axis-tick-value').last()).toHaveText(
    chartLabel(todayIn()),
  );
});

test.describe('DSH-11 quick log dialogs', () => {
  for (const panel of ['food', 'body'] as const) {
    test(`${panel}: opens, closes and links to logs`, async ({authedPage: page}) => {
      await page.goto('/dashboard');

      let panelDialog = await openQuickLog(page, panel);
      await expect(panelDialog).toBeVisible();
      await panelDialog.getByRole('button', {name: 'Close'}).click();
      await expect(panelDialog).toBeHidden();

      panelDialog = await openQuickLog(page, panel);
      await page.keyboard.press('Escape');
      await expect(panelDialog).toBeHidden();

      panelDialog = await openQuickLog(page, panel);
      await panelDialog.getByRole('link', {name: 'View logs'}).click();
      // Weight lives on the Body tab.
      await expect(page).toHaveURL(`/logs?tab=${panel}`);
      await expect(dialog(page, `Log ${panel}`)).toHaveCount(0);
    });
  }
});

test('DSH-12 new users get first steps until they log food', async ({page, makeUser, db}) => {
  const user = await makeUser({goals: null});
  await signInOrThrow(page.context().request, user.email, user.password);
  await page.goto('/dashboard');

  const steps = card(page, 'Get started');
  await expect(steps).toContainText("You're on a default of 2,000 kcal a day.");
  await expect(steps.getByRole('link', {name: 'Set goals'})).toHaveAttribute('href', '/profile');
  await expect(steps.getByRole('link', {name: 'Make a plan'})).toBeVisible();

  // A finished step is ticked and loses its button.
  await seedExerciseGoal(db, user.id, {name: 'Squats'});
  await page.reload();
  await expect(steps).toContainText('Your weekly plan is ready.');
  await expect(steps.getByRole('link', {name: 'Make a plan'})).toHaveCount(0);

  await steps.getByRole('button', {name: 'Log your first meal'}).click();
  await expect(dialog(page, 'Log food')).toBeVisible();
  await page.keyboard.press('Escape');

  // Past the first meal, only the default goal is still pointed out.
  await expect(page.getByRole('link', {name: 'Set yours'})).toHaveCount(0);
  await seedFood(db, user.id, {calories: 100, loggedAt: noonDaysAgo(30)});
  await page.reload();
  await expect(page.getByRole('link', {name: 'Set yours'})).toHaveAttribute('href', '/profile');
  await expect(steps).toHaveCount(0);
});

test('DSH-12b a goal the user set is not called a default', async ({
  authedPage: page,
  db,
  user,
}) => {
  await page.goto('/dashboard');
  await expect(card(page, 'Get started')).toContainText('Your goal is 2,000 kcal a day.');
  await seedFood(db, user.id);
  await page.reload();
  await expect(card(page, 'Get started')).toHaveCount(0);
  await expect(page.getByRole('link', {name: 'Set yours'})).toHaveCount(0);
});

test('DSH-13 the week says what it shows', async ({authedPage: page, db, user}) => {
  for (const [days, calories, protein] of [
    [1, 1900, 160],
    [2, 2000, 150],
    [3, 2400, 90],
  ] as const) {
    await seedFood(db, user.id, {calories, protein, loggedAt: noonDaysAgo(days)});
  }
  // Today is still being logged, so it doesn't count yet.
  await seedFood(db, user.id, {calories: 100, protein: 5});
  await seedWeight(db, user.id, {weight: 82.5, loggedAt: noonDaysAgo(50)});
  await page.goto('/dashboard');

  const week = await weekChart(page, 'Calories');
  await expect(week).toContainText('Within your 2,000 kcal goal on 2 of 3 logged days');
  await expect(week).toContainText('7-day avg 2100 kcal');
  await weekChart(page, 'Protein');
  await expect(week).toContainText('Reached your 150 g goal on 2 of 3 logged days');
  await weekChart(page, 'Weight');
  await expect(week).toContainText('Last weighed 7 weeks ago: 82.5 kg');
});

test('DASH-SCROLL the page is where it was after a dialog closes @mobile', async ({
  authedPage: page,
}) => {
  await page.goto('/dashboard');
  const top = () => page.evaluate(() => window.scrollY);
  // What a phone does to the page behind while the keyboard is open.
  const pushByKeyboard = () => page.evaluate(() => window.scrollTo(0, 300));
  await page.evaluate(() => window.scrollTo(0, 20));
  expect(await top()).toBe(20);

  let form = await openQuickLog(page, 'food');
  await form.getByLabel('Food name').fill('Banana');
  await form.getByLabel('Calories', {exact: true}).fill('105');
  await pushByKeyboard();
  expect(await top()).toBe(300);
  await form.getByRole('button', {name: 'Log food'}).click();
  await expect(form).toBeHidden();
  expect(await top()).toBe(20);

  // The keyboard moves the page again as it slides away.
  await page.evaluate(() => {
    window.scrollTo(0, 250);
    window.visualViewport!.dispatchEvent(new Event('resize'));
  });
  expect(await top()).toBe(20);

  // Closed without logging, too.
  form = await openQuickLog(page, 'food');
  await pushByKeyboard();
  await form.getByRole('button', {name: 'Close'}).click();
  await expect(form).toBeHidden();
  expect(await top()).toBe(20);
});
