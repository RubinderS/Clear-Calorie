import type {BrowserContext, Page} from '@playwright/test';
import {test, expect, onNextDialog} from '../../fixtures/test';
import {seedExerciseGoal, seedFood, seedSavedFood} from '../../fixtures/db';
import {
  calorieSummary,
  card,
  dialog,
  logPlanned,
  openAccountMenu,
  openQuickLog,
} from '../../fixtures/ui';

test.use({serviceWorkers: 'allow'});

const status = (page: Page) => page.getByRole('status', {name: 'Connection'});

/** The pages saved on the device for the signed-in user. */
function savedPages(page: Page) {
  return page.evaluate(async () => {
    const names = (await caches.keys()).filter((name) => name.startsWith('clearcalorie-user-'));
    const keys = await Promise.all(
      names.map(async (name) => (await caches.open(name)).keys()),
    );
    return keys.flat().map(({url}) => new URL(url).pathname + new URL(url).search);
  });
}

/** Opens the app and waits until it's ready to be used offline. */
async function install(page: Page) {
  await page.goto('/dashboard');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
    timeout: 30_000,
  });
  await expect.poll(() => savedPages(page)).toContain('/profile');
}

/** Text in the saved copy of a page. */
function savedCopyHas(page: Page, path: string, text: string) {
  return page.evaluate(
    async ([key, wanted]) => {
      const copy = await caches.match(key, {ignoreVary: true});
      return (await copy?.text())?.includes(wanted) ?? false;
    },
    [path, text],
  );
}

async function logFood(page: Page, name: string, calories: string) {
  const form = await openQuickLog(page, 'food');
  await form.getByLabel('Food name').fill(name);
  await form.getByLabel('Calories', {exact: true}).fill(calories);
  await form.getByRole('button', {name: 'Log food'}).click();
  await expect(dialog(page, 'Log food')).toBeHidden();
}

/** Logs a planned exercise as planned, without a workout. */
async function tickOff(page: Page, name: string) {
  const main = page.locator('[data-exercise-page]');
  await logPlanned(main, name);
  await main.getByRole('button', {name: 'Done', exact: true}).click();
}

async function reconnect(context: BrowserContext) {
  await context.setOffline(false);
}

test('OFF-01 pages open without a connection', async ({authedPage: page, context, db, user}) => {
  await seedFood(db, user.id, {name: 'Toast', calories: 200});
  await seedSavedFood(db, user.id, {name: 'Rice', calories: 130, isPinned: true});
  await install(page);

  await context.setOffline(true);
  await page.reload();
  await expect(calorieSummary(page).amount).toHaveText(/^200 of/);

  // Moving around, to pages not visited before.
  const nav = page.locator('header nav');
  for (const label of ['Logs', 'Foods', 'Exercise']) {
    await nav.getByRole('link', {name: label}).click();
    await expect(page).toHaveURL(new RegExp(`/${label.toLowerCase()}$`));
    await expect(nav.getByRole('link', {name: label})).toBeVisible();
  }
  await page.goto('/logs?tab=body');
  await expect(page).toHaveURL('/logs?tab=body');

  // The saved foods are there to pick from.
  await page.goto('/dashboard');
  await expect(status(page)).toContainText("You're offline");
  const form = await openQuickLog(page, 'food');
  await form.getByLabel('Food name').click();
  await expect(form.getByRole('listitem').filter({hasText: 'Rice'})).toBeVisible();
});

test('OFF-02 a page that was never saved says so', async ({authedPage: page, context}) => {
  await install(page);
  await context.setOffline(true);
  await page.goto('/register');
  await expect(page.getByRole('heading', {name: "You're offline"})).toBeVisible();

  await reconnect(context);
  await page.getByRole('button', {name: 'Try again'}).click();
  await expect(page.getByRole('heading', {name: "You're offline"})).toHaveCount(0);
});

test('OFF-03 food logged offline is sent once connected, with its own time', async ({
  authedPage: page,
  context,
  db,
  user,
}) => {
  await install(page);
  await context.setOffline(true);
  await logFood(page, 'Banana', '105');
  const loggedBy = Date.now();
  await expect(status(page)).toContainText('not in your totals yet: Banana');

  // It survives closing the app.
  await page.reload();
  await expect(status(page)).toContainText('Banana');
  await logFood(page, 'Apple', '50');
  expect(await db.foodLog.count({where: {userId: user.id}})).toBe(0);

  await page.waitForTimeout(3000);
  await reconnect(context);
  await expect(calorieSummary(page).amount).toHaveText(/^155 of/, {timeout: 20_000});
  await expect(status(page)).toHaveCount(0);
  const logs = await db.foodLog.findMany({where: {userId: user.id}});
  expect(logs.map((log) => log.name).sort()).toEqual(['Apple', 'Banana']);
  const banana = logs.find((log) => log.name === 'Banana')!;
  expect(banana.loggedAt.getTime()).toBeLessThan(loggedBy + 1500);
});

test('OFF-04 a planned exercise ticked off offline', async ({
  authedPage: page,
  context,
  db,
  user,
}) => {
  await seedExerciseGoal(db, user.id, {name: 'Squats', sets: 3, reps: 10});
  await seedExerciseGoal(db, user.id, {name: 'Lunges', sets: 3, reps: 10});
  await install(page);
  await context.setOffline(true);
  await page.goto('/exercise');
  const main = page.locator('[data-exercise-page]');
  await tickOff(page, 'Squats');
  await expect(main.getByText('1 of 2 done')).toBeVisible();
  await tickOff(page, 'Lunges');
  await expect(main.getByText('2 of 2 done')).toBeVisible();

  // Still done after opening the app again, and can be undone.
  await page.reload();
  await expect(main.getByText('2 of 2 done')).toBeVisible();
  await card(main, 'Done today').getByRole('button', {name: 'Undo Lunges'}).click();
  await expect(main.getByText('1 of 2 done')).toBeVisible();

  await reconnect(context);
  await expect
    .poll(() => db.exerciseLog.count({where: {userId: user.id}}), {timeout: 20_000})
    .toBe(1);
  await expect(main.getByText('1 of 2 done')).toBeVisible();
});

test('OFF-05 the saved pages follow what is logged', async ({authedPage: page}) => {
  await install(page);
  await logFood(page, 'Dragonfruit', '60');
  await expect
    .poll(() => savedCopyHas(page, '/logs', 'Dragonfruit'), {timeout: 15_000})
    .toBe(true);
});

test('OFF-06 signing out deletes the saved pages', async ({authedPage: page, context}) => {
  await install(page);
  expect(await savedPages(page)).toContain('/dashboard');
  await openAccountMenu(page);
  const confirmed = onNextDialog(page, 'accept');
  await page.getByRole('button', {name: 'Sign out'}).click();
  await confirmed;
  await expect(page).toHaveURL('/');
  expect(await savedPages(page)).toEqual([]);

  await context.setOffline(true);
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', {name: "You're offline"})).toBeVisible();
});

test('OFF-07 a log the server turns down is reported', async ({
  authedPage: page,
  context,
  db,
  user,
}) => {
  const goal = await seedExerciseGoal(db, user.id, {name: 'Squats', sets: 3, reps: 10});
  await install(page);
  await context.setOffline(true);
  await page.goto('/exercise');
  await tickOff(page, 'Squats');
  await expect(page.getByText('1 of 1 done')).toBeVisible();
  // Taken out of the plan on another device meanwhile.
  await db.exerciseGoal.delete({where: {id: goal.id}});

  await page.goto('/dashboard');
  await reconnect(context);
  await expect(status(page)).toContainText("Couldn't log Squats: Goal not found", {
    timeout: 20_000,
  });
  await page.getByRole('button', {name: 'Dismiss Squats'}).click();
  await expect(status(page)).toHaveCount(0);
});

test('OFF-08 changes that need a connection say so', async ({authedPage: page, context}) => {
  await install(page);
  await context.setOffline(true);
  const answer = await page.evaluate(async () => {
    const response = await fetch('/api/goals', {method: 'POST', body: '{}'});
    return {status: response.status, body: await response.json()};
  });
  expect(answer.status).toBe(503);
  expect(answer.body.error).toContain("You're offline");
});
