import {format, parseISO} from 'date-fns';
import {test, expect} from '../../fixtures/test';
import {seedBodyMetric, seedBodyMetricLog, seedFood, seedWeight} from '../../fixtures/db';
import {daysAgoIn, noonDaysAgo} from '../../fixtures/dates';
import {card} from '../../fixtures/ui';
import {expectedWeeklyChange} from '../../../lib/combined-trend';
import {ageFromBirthYear, calculateMaintenance} from '../../../lib/tdee';

/** The Week column's start, e.g. "Nov 22" for the week starting 7 days ago. */
const weekLabel = (daysAgo: number) => format(parseISO(daysAgoIn(daysAgo)), 'MMM d');

const escapeRegExp =(text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const PROFILE = {
  sex: 'male',
  birthYear: 1990,
  heightCm: 180,
  bodyFatPct: null,
  activityLevel: 'sedentary',
  goal: 'maintain',
} as const;

test('TR-01 the Trends tab lines up calories, weight and measurements week by week', async ({
  authedPage: page,
  db,
  user,
}) => {
  for (const [days, calories] of [
    [0, 5000], // today, still being logged
    [1, 2000],
    [3, 1800], // last 7 days: 1900 kcal
    [9, 2200], // the 7 before
  ]) {
    await seedFood(db, user.id, {calories, loggedAt: noonDaysAgo(days)});
  }
  for (const [days, weight] of [
    [0, 70], // today, left out like today's food
    [1, 80],
    [5, 81], // last 7 days: 80.5 kg
    [9, 82], // the 7 before, so the change is -1.5 kg
  ]) {
    await seedWeight(db, user.id, {weight, loggedAt: noonDaysAgo(days)});
  }
  const waist = await seedBodyMetric(db, user.id);
  await seedBodyMetricLog(db, waist.id, {value: 90, loggedAt: noonDaysAgo(2)});
  await db.profile.create({data: {...PROFILE, userId: user.id}});

  // Too few days with both logged for the adaptive figure, so it's the formula's.
  const {maintenance} = calculateMaintenance({
    ...PROFILE,
    age: ageFromBirthYear(PROFILE.birthYear, Number(daysAgoIn(1).slice(0, 4))),
    weightKg: 80, // the latest weigh-in up to yesterday
  });
  const expected = (calories: number) => {
    const change = Math.round(expectedWeeklyChange(calories, maintenance) * 100) / 100;
    return `${change > 0 ? '+' : ''}${change}`;
  };

  await page.goto('/logs');
  const tabs = page.getByRole('navigation', {name: 'Log type'});
  await tabs.getByRole('link', {name: 'Trends'}).click();
  await expect(page).toHaveURL('/logs?tab=trends');
  await expect(tabs.getByRole('link', {name: 'Trends'})).toHaveAttribute('aria-current', 'page');

  const stacked = card(page, 'Calories and weight');
  await expect(stacked.getByRole('heading', {name: 'Avg calories per day'})).toBeVisible();
  await expect(stacked.getByText('Goal 2000 kcal')).toBeVisible();
  await expect(stacked.getByText(`Maintenance ${maintenance} kcal`)).toBeVisible();
  await expect(stacked.getByRole('heading', {name: 'Avg weight (kg)'})).toBeVisible();
  await expect(stacked.getByRole('heading', {name: 'Avg waist (cm)'})).toBeVisible();

  // Hovering one chart shows the same week in every chart.
  const charts = stacked.locator('.recharts-wrapper');
  await expect(charts).toHaveCount(3);
  const box = (await charts.first().boundingBox())!;
  await page.mouse.move(box.x + box.width - 20, box.y + box.height / 2);
  const tooltips = stacked.locator('.recharts-tooltip-wrapper');
  await expect(tooltips.filter({hasText: 'Avg calories : 1900 kcal'})).toBeVisible();
  await expect(tooltips.filter({hasText: 'Avg weight : 80.5 kg'})).toBeVisible();
  await expect(tooltips.filter({hasText: 'Avg waist : 90 cm'})).toBeVisible();

  const change = card(page, 'Expected vs actual change');
  await expect(change.getByText(/formula estimate until you've logged/)).toBeVisible();
  await change.getByText('Week by week').click();
  const rows = change.getByRole('row');
  await expect(rows).toHaveCount(3);
  await expect(rows.first().getByRole('columnheader')).toHaveText([
    'Week',
    'Calorieskcal/day',
    'Weightkg',
    'Actualkg',
    'Expectedkg',
  ]);
  await expect(rows.nth(1).getByRole('rowheader')).toHaveText(
    new RegExp(`^${escapeRegExp(weekLabel(7))}`),
  );
  await expect(rows.nth(1).getByRole('cell')).toHaveText(['1900', '80.5', '-1.5', expected(1900)]);
  // The week before has no weigh-ins before it, so no actual change.
  await expect(rows.nth(2).getByRole('cell')).toHaveText(['2200', '82', '–', expected(2200)]);
});

test('TR-02 without a profile or any logs', async ({authedPage: page, db, user}) => {
  await page.goto('/logs?tab=trends');
  await expect(
    card(page, 'Calories and weight').getByText('Nothing logged in the 12 weeks before today.'),
  ).toBeVisible();

  await seedFood(db, user.id, {calories: 1800, loggedAt: noonDaysAgo(2)});
  await page.reload();
  const change = card(page, 'Expected vs actual change');
  await expect(change.getByRole('link', {name: 'Fill in your profile'})).toHaveAttribute(
    'href',
    '/profile',
  );
  // Without a measurement logged, there's no chart for one.
  await expect(card(page, 'Calories and weight').locator('.recharts-wrapper')).toHaveCount(2);
  await change.getByText('Week by week').click();
  const rows = change.getByRole('row');
  await expect(rows).toHaveCount(2);
  await expect(rows.first().getByRole('columnheader')).toHaveText([
    'Week',
    'Calorieskcal/day',
    'Weightkg',
    'Actualkg',
  ]);
  await expect(rows.nth(1).getByRole('cell')).toHaveText(['1800', '–', '–']);
});
