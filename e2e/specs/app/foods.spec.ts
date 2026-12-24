import type {Page} from '@playwright/test';
import {
  test,
  expect,
  nextApiRequest,
  onNextDialog,
  trackRequests,
} from '../../fixtures/test';
import {seedSavedFood} from '../../fixtures/db';
import {card, dialog, openQuickLog} from '../../fixtures/ui';

function foodDialog(page: Page, label: 'Add food' | 'Edit food') {
  const panel = dialog(page, label);
  return {
    panel,
    name: panel.getByLabel('Food name'),
    calories: panel.getByLabel('Calories', {exact: true}),
    protein: panel.getByLabel('Protein (g)'),
    fat: panel.getByLabel('Fat (g)', {exact: true}),
    saturatedFat: panel.getByLabel('of which saturated (g)'),
    per100g: panel.getByRole('radio', {name: 'Per 100 g'}),
    serve: panel.getByRole('radio', {name: 'Per serve'}),
    save: panel.getByRole('button', {name: 'Save food'}),
    alert: panel.getByRole('alert'),
  };
}

const rows = (page: Page) => page.getByRole('list', {name: 'My foods'}).getByRole('listitem');
const addButton = (page: Page) => card(page, 'My foods').getByRole('button', {name: 'Add food'});

test('FOODS-01 add foods per 100 g and per serve, then log one', async ({
  authedPage: page,
  db,
  user,
}) => {
  await page.goto('/foods');
  await expect(card(page, 'My foods')).toContainText('No foods yet.');

  await addButton(page).click();
  const form = foodDialog(page, 'Add food');
  await expect(form.per100g).toBeChecked();
  // The weight isn't part of a per-100 g food's name.
  await form.name.fill('100g cooked rice');
  await form.calories.fill('130');
  await form.protein.fill('2.7');
  const saved = nextApiRequest(page, '/api/saved-food');
  await form.save.click();
  expect((await saved).postDataJSON()).toEqual({
    name: 'cooked rice',
    calories: 130,
    protein: 2.7,
    carbs: 0,
    fat: 0,
    saturatedFat: 0,
    per100g: true,
    isPinned: false,
  });
  await expect(form.panel).toBeHidden();
  await expect(rows(page)).toHaveText([/^cooked rice\s*Per 100 g\s*130 kcal · P: 2\.7g/]);

  await addButton(page).click();
  await form.serve.check();
  await form.name.fill('Protein shake');
  await form.calories.fill('122');
  await form.save.click();
  await expect(rows(page)).toHaveText([/^cooked rice/, /^Protein shake\s*Per serve\s*122 kcal/]);
  // Saving a food logs nothing.
  expect(await db.foodLog.count({where: {userId: user.id}})).toBe(0);

  await page.locator('header nav').getByRole('link', {name: 'Dashboard'}).click();
  const log = await openQuickLog(page, 'food');
  await log.getByLabel('Food name').fill('76g rice');
  await log.getByRole('listitem').click();
  await expect(log.getByLabel('Calories', {exact: true})).toHaveValue('98.8');
});

test('FOODS-02 edit, rename and change the basis', async ({authedPage: page, db, user}) => {
  const item = await seedSavedFood(db, user.id, {name: 'Oats', calories: 300, isPinned: true});
  await page.goto('/foods');
  await page.getByRole('button', {name: 'Edit Oats'}).click();
  const form = foodDialog(page, 'Edit food');
  await expect(form.name).toHaveValue('Oats');
  await expect(form.calories).toHaveValue('300');
  await expect(form.serve).toBeChecked();

  await form.per100g.check();
  await form.name.fill('Rolled oats');
  await form.calories.fill('380');
  await form.save.click();
  await expect(rows(page)).toHaveText([/^Rolled oats\s*Per 100 g\s*380 kcal/]);
  expect(await db.savedFoodItem.findUnique({where: {id: item.id}})).toMatchObject({
    name: 'Rolled oats',
    calories: 380,
    per100g: true,
    isPinned: true,
  });
});

test('FOODS-03 pin and delete', async ({authedPage: page, db, user}) => {
  await seedSavedFood(db, user.id, {name: 'Pancakes', calories: 400});
  await page.goto('/foods');
  const pin = page.getByRole('button', {name: 'Pin Pancakes'});
  await expect(pin).toHaveAttribute('aria-pressed', 'false');
  await pin.click();
  await expect(pin).toHaveAttribute('aria-pressed', 'true');
  expect(await db.savedFoodItem.findFirst({where: {userId: user.id}})).toMatchObject({
    calories: 400,
    isPinned: true,
  });

  const deletes = trackRequests(page, '/api/saved-food');
  const dismissed = onNextDialog(page, 'dismiss');
  await page.getByRole('button', {name: 'Delete Pancakes'}).click();
  expect(await dismissed).toBe(
    'Delete "Pancakes" from your foods? This cannot be undone. Existing food logs will not be affected.',
  );
  expect(deletes).toEqual([]);

  void onNextDialog(page, 'accept');
  await page.getByRole('button', {name: 'Delete Pancakes'}).click();
  await expect(rows(page)).toHaveCount(0);
  expect(await db.savedFoodItem.count({where: {userId: user.id}})).toBe(0);
});

test('FOODS-04 problems keep the dialog open', async ({authedPage: page, db, user}) => {
  await seedSavedFood(db, user.id, {name: 'Apple', calories: 80});
  await page.goto('/foods');
  await addButton(page).click();
  const form = foodDialog(page, 'Add food');
  await form.name.fill('Apple');
  await form.calories.fill('52');
  await form.fat.fill('1');
  await form.saturatedFat.fill('2');
  await form.save.click();
  await expect(form.alert).toHaveText('Saturated fat cannot exceed total fat.');

  await form.saturatedFat.fill('0');
  await form.save.click();
  await expect(form.alert).toHaveText('An item with this name already exists');

  await form.name.fill('100g');
  await form.save.click();
  await expect(form.alert).toHaveText('Enter a name for this food.');
  expect(await db.savedFoodItem.count({where: {userId: user.id}})).toBe(1);
});

test('FOODS-05 search', async ({authedPage: page, db, user}) => {
  await seedSavedFood(db, user.id, {name: 'Rice'});
  await seedSavedFood(db, user.id, {name: 'Daal'});
  await page.goto('/foods');
  await expect(rows(page)).toHaveText([/^Daal/, /^Rice/]);
  await page.getByLabel('Search foods').fill('RI');
  await expect(rows(page)).toHaveText([/^Rice/]);
  await page.getByLabel('Search foods').fill('zzz');
  await expect(card(page, 'My foods')).toContainText('No foods match your search.');
});
