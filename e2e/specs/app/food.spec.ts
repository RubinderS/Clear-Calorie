import type {Locator, Page} from '@playwright/test';
import {
  test,
  expect,
  nextApiRequest,
  trackRequests,
} from '../../fixtures/test';
import {seedSavedFood} from '../../fixtures/db';
import {calorieSummary, openQuickLog} from '../../fixtures/ui';

// Scoped to the dialog: Next.js's route announcer is also role=alert.
function panelAlert(page: Page) {
  return page.getByRole('dialog', {name: 'Log food'}).getByRole('alert');
}

async function openFood(page: Page) {
  await page.goto('/dashboard');
  return openQuickLog(page, 'food');
}

function fields(form: Locator) {
  return {
    name: form.getByLabel('Food name'),
    calories: form.getByLabel('Calories', {exact: true}),
    protein: form.getByLabel('Protein (g)'),
    carbs: form.getByLabel('Carbs (g)'),
    fat: form.getByLabel('Fat (g)', {exact: true}),
    saturatedFat: form.getByLabel('of which saturated (g)'),
    submit: form.getByRole('button', {name: 'Log food'}),
    suggestions: form.getByRole('listitem'),
  };
}

test('FOOD-01 log a food with just name and calories', async ({
  authedPage: page,
  db,
  user,
}) => {
  const form = fields(await openFood(page));
  await form.name.fill('Banana');
  await form.calories.fill('105');

  const request = nextApiRequest(page, '/api/food');
  await form.submit.click();
  const sent = await request;
  expect(sent.postDataJSON()).toEqual({
    name: 'Banana',
    calories: 105,
    protein: 0,
    carbs: 0,
    fat: 0,
    saturatedFat: 0,
    healthAlert: null,
  });
  const response = await sent.response();
  expect(response?.status()).toBe(201);
  expect(await response?.json()).toMatchObject({id: expect.any(String), name: 'Banana'});

  await expect(page.getByRole('dialog', {name: 'Log food'})).toBeHidden();
  await expect(calorieSummary(page).amount).toHaveText(/^105 of/);
  expect(await db.foodLog.count({where: {userId: user.id}})).toBe(1);
});

test('FOOD-02 decimal macros are kept', async ({authedPage: page, db, user}) => {
  const form = fields(await openFood(page));
  await form.name.fill('  Greek yoghurt  ');
  await form.calories.fill('146.5');
  await form.protein.fill('12.5');
  await form.carbs.fill('6.2');
  await form.fat.fill('7.5');
  await form.saturatedFat.fill('4.8');

  const request = nextApiRequest(page, '/api/food');
  await form.submit.click();
  // FOOD-05: the name is trimmed before sending.
  expect((await request).postDataJSON()).toMatchObject({
    name: 'Greek yoghurt',
    calories: 146.5,
    protein: 12.5,
    carbs: 6.2,
    fat: 7.5,
    saturatedFat: 4.8,
  });
  await expect(calorieSummary(page).amount).toHaveText(/^146\.5 of/);
  expect(await db.foodLog.findFirst({where: {userId: user.id}})).toMatchObject({
    protein: 12.5,
    saturatedFat: 4.8,
  });
});

test('FOOD-03 saturated fat above total fat is blocked', async ({authedPage: page}) => {
  const calls = trackRequests(page, '/api/food');
  const form = fields(await openFood(page));
  await form.name.fill('Butter');
  await form.calories.fill('100');
  await form.fat.fill('2');
  await form.saturatedFat.fill('3');
  await form.submit.click();

  await expect(panelAlert(page)).toHaveText('Saturated fat cannot exceed total fat.');
  await expect(form.saturatedFat).toHaveAttribute('aria-invalid', 'true');
  await expect(form.saturatedFat).toHaveAttribute('aria-describedby', 'saturatedFat-error');
  expect(calls).toEqual([]);
});

test('FOOD-04 name and calories are required', async ({authedPage: page}) => {
  const calls = trackRequests(page, '/api/food');
  const form = fields(await openFood(page));
  await form.submit.click();
  await expect(form.name).toHaveJSProperty('validity.valueMissing', true);
  await form.name.fill('Apple');
  await form.submit.click();
  await expect(form.calories).toHaveJSProperty('validity.valueMissing', true);
  await form.calories.fill('-5');
  await form.submit.click();
  await expect(form.calories).toHaveJSProperty('validity.rangeUnderflow', true);
  expect(calls).toEqual([]);
});

test.describe('Saved food suggestions', () => {
  test.beforeEach(async ({db, user}) => {
    await seedSavedFood(db, user.id, {
      name: 'Porridge',
      calories: 300,
      protein: 10,
      carbs: 50,
      fat: 5,
      saturatedFat: 1,
      isPinned: true,
    });
    await seedSavedFood(db, user.id, {name: 'Pancakes', calories: 400, isPinned: true});
    await seedSavedFood(db, user.id, {name: 'Apple', calories: 80});
    await seedSavedFood(db, user.id, {name: 'Avocado toast', calories: 320});
  });

  test('FOOD-07 pinned items first, then filtered by name', async ({authedPage: page}) => {
    const form = fields(await openFood(page));
    await form.name.focus();
    await expect(form.suggestions).toHaveText([/📌 Pancakes\s*400 kcal/, /📌 Porridge\s*300 kcal/]);

    await form.name.fill('A');
    // Case-insensitive substring match; pinned first, then A–Z.
    await expect(form.suggestions).toHaveText([/Pancakes/, /Apple/, /Avocado toast/]);

    await form.name.fill('zzz');
    await expect(form.suggestions).toHaveCount(0);

    // The open list covers the fields below, so blur the input directly.
    await form.name.fill('o');
    await expect(form.suggestions).not.toHaveCount(0);
    await form.name.blur();
    await expect(form.suggestions).toHaveCount(0);
  });

  test('FOOD-07 at most eight suggestions', async ({authedPage: page, db, user}) => {
    for (let i = 0; i < 10; i++) {
      await seedSavedFood(db, user.id, {name: `Snack bar ${i}`});
    }
    const form = fields(await openFood(page));
    await form.name.fill('snack');
    await expect(form.suggestions).toHaveCount(8);
  });

  test('FOOD-08 choosing a suggestion fills the form; the saved food never changes', async ({
    authedPage: page,
    db,
    user,
  }) => {
    const form = fields(await openFood(page));
    await form.name.fill('porr');
    await form.suggestions.filter({hasText: 'Porridge'}).click();

    await expect(form.name).toHaveValue('Porridge');
    await expect(form.calories).toHaveValue('300');
    await expect(form.protein).toHaveValue('10');
    await expect(form.carbs).toHaveValue('50');
    await expect(form.fat).toHaveValue('5');
    await expect(form.saturatedFat).toHaveValue('1');

    // Logging is all this window does; foods are managed on the Foods page.
    await expect(page.getByRole('dialog', {name: 'Log food'}).getByRole('checkbox')).toHaveCount(0);
    await expect(page.getByRole('dialog', {name: 'Log food'}).getByRole('radio')).toHaveCount(0);

    const saves = trackRequests(page, '/api/saved-food');
    await form.calories.fill('320');
    await form.submit.click();
    await expect(page.getByRole('dialog', {name: 'Log food'})).toBeHidden();
    expect(saves.filter((call) => !call.startsWith('GET'))).toEqual([]);
    expect(await db.foodLog.findFirst({where: {userId: user.id}})).toMatchObject({
      name: 'Porridge',
      calories: 320,
    });
    expect(
      await db.savedFoodItem.findFirst({where: {userId: user.id, name: 'Porridge'}}),
    ).toMatchObject({calories: 300, isPinned: true});
  });});

test.describe('Per-100 g foods', () => {
  const RICE = {
    name: 'Rice',
    calories: 130,
    protein: 2.7,
    carbs: 28,
    fat: 0.3,
    saturatedFat: 0.1,
    per100g: true,
  };
  const DAAL = {
    name: 'Daal (no oil)',
    calories: 90,
    protein: 5.5,
    carbs: 13,
    fat: 1.2,
    saturatedFat: 0.2,
    per100g: true,
  };

  test('FOOD-16 a typed weight is not part of the name; meals add up', async ({
    authedPage: page,
    db,
    user,
  }) => {
    await seedSavedFood(db, user.id, RICE);
    await seedSavedFood(db, user.id, DAAL);
    await seedSavedFood(db, user.id, {name: 'Rice cakes', calories: 67});
    const panel = await openFood(page);
    const form = fields(panel);

    await form.name.fill('rice');
    await expect(form.suggestions).toHaveText([
      /^Rice\s*130 kcal\s*Per 100 g/,
      /^Rice cakes\s*67 kcal\s*Per serve/,
    ]);
    await form.name.fill('50 grams of rice');
    await expect(form.suggestions).toHaveText([/^Rice\s*50 g · 65 kcal\s*Per 100 g/]);
    await form.suggestions.first().click();

    // The same form, filled in for that weight.
    await expect(form.name).toHaveValue('50g Rice');
    await expect(form.calories).toHaveValue('65');
    await expect(form.carbs).toHaveValue('14');
    await expect(form.suggestions).toHaveCount(0);

    await form.name.fill('76g Rice');
    await expect(form.calories).toHaveValue('98.8');
    await form.name.fill('74g Rice');
    await expect(form.calories).toHaveValue('96.2');

    // A comma adds another food; Enter picks the only one that fits.
    await form.name.fill('50g Rice, 150g daal');
    await expect(form.calories).toHaveValue('');
    await expect(form.suggestions).toHaveText([/^Daal \(no oil\)\s*150 g · 135 kcal/]);
    await form.name.press('Enter');
    await expect(form.name).toHaveValue('50g Rice, 150g Daal (no oil)');
    await expect(form.calories).toHaveValue('200');

    const logged = nextApiRequest(page, '/api/food');
    await form.submit.click();
    expect((await logged).postDataJSON()).toEqual({
      name: '50g Rice, 150g Daal (no oil)',
      calories: 200,
      protein: 9.6,
      carbs: 33.5,
      fat: 2,
      saturatedFat: 0.4,
      healthAlert: null,
    });
    await expect(page.getByRole('dialog', {name: 'Log food'})).toBeHidden();
  });

  test('FOOD-17 without a weight, 100 g is filled in ready to type over', async ({
    authedPage: page,
    db,
    user,
  }) => {
    const calls = trackRequests(page, '/api/food');
    await seedSavedFood(db, user.id, RICE);
    const form = fields(await openFood(page));
    await form.name.fill('rice');
    await form.suggestions.first().click();
    await expect(form.name).toHaveValue('100g Rice');
    await expect(form.calories).toHaveValue('130');

    await expect
      .poll(() => page.evaluate(() => document.getSelection()?.toString()))
      .toBe('100');
    await page.keyboard.type('80');
    await expect(form.name).toHaveValue('80g Rice');
    await expect(form.calories).toHaveValue('104');

    // An unknown food never logs with only the known one's numbers.
    await form.name.fill('80g Rice, 100g paneer');
    await expect(form.calories).toHaveValue('');
    await form.submit.click();
    await expect(form.calories).toHaveJSProperty('validity.valueMissing', true);
    expect(calls).toEqual([]);

    // Numbers typed by hand are kept when the name changes.
    await form.calories.fill('400');
    await form.name.fill('80g Rice, 100g paneer curry');
    await expect(form.calories).toHaveValue('400');
  });
});

test('FOOD-18 a typed count scales a per-serve food, also in a weighed meal', async ({
  authedPage: page,
  db,
  user,
}) => {
  await seedSavedFood(db, user.id, {name: '1 bread', calories: 80, protein: 4});
  await seedSavedFood(db, user.id, {name: 'Rice', calories: 130, per100g: true});
  const form = fields(await openFood(page));

  await form.name.fill('two bread');
  await expect(form.suggestions).toHaveText([/^1 bread\s*2 bread · 160 kcal\s*Per serve/]);
  await form.name.press('Enter');
  await expect(form.name).toHaveValue('2 bread');
  await expect(form.calories).toHaveValue('160');
  await expect(form.protein).toHaveValue('8');

  await form.name.fill('3 bread');
  await expect(form.calories).toHaveValue('240');
  await form.name.fill('3 bread, 50g rice');
  await expect(form.calories).toHaveValue('305');

  const logged = nextApiRequest(page, '/api/food');
  await form.submit.click();
  expect((await logged).postDataJSON()).toMatchObject({
    name: '3 bread, 50g Rice',
    calories: 305,
    protein: 12,
  });
});

test('FOOD-11 submit button shows progress', async ({authedPage: page}) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/food', async (route) => {
    await held;
    await route.continue();
  });
  const form = fields(await openFood(page));
  await form.name.fill('Tea');
  await form.calories.fill('2');
  await form.submit.click();
  await expect(
    page.getByRole('dialog', {name: 'Log food'}).getByRole('button', {name: 'Saving...'}),
  ).toBeDisabled();
  release();
  await expect(page.getByRole('dialog', {name: 'Log food'})).toBeHidden();
});

test('FOOD-12 server failure leaves the dialog open without a message', async ({
  authedPage: page,
}) => {
  await page.route('**/api/food', (route) =>
    route.fulfill({status: 500, json: {error: 'Failed to log food'}}),
  );
  const panel = await openFood(page);
  const form = fields(panel);
  await form.name.fill('Tea');
  await form.calories.fill('2');
  const response = page.waitForResponse('**/api/food');
  await form.submit.click();
  await response;

  // FINDING: unlike the exercise form, no error is shown to the user.
  await expect(panel).toBeVisible();
  await expect(form.name).toHaveValue('Tea');
  await expect(form.submit).toBeEnabled();
  await expect(panel.getByRole('alert')).toHaveCount(0);
});

test('FOOD-13 no AI estimate when AI is off', async ({authedPage: page}) => {
  const form = fields(await openFood(page));
  await expect(
    page.getByRole('button', {name: 'Estimate nutrition with AI'}),
  ).toHaveCount(0);
  await expect(form.name).not.toHaveAttribute('placeholder');
});
