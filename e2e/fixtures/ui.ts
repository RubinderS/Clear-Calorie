// Locators for recurring pieces of the UI, so specs read as behaviour.
import type {Locator, Page} from '@playwright/test';

/** A Card, found by its title (CardTitle renders an h3). */
export function card(scope: Page | Locator, title: string | RegExp) {
  const page = 'page' in scope ? scope.page() : scope;
  return scope
    .locator('div[class*="bg-card/80"]')
    .filter({has: page.getByRole('heading', {name: title, exact: true})});
}

/** A set for an exercise form: a number of reps, or a time like '0:45'. */
export type SetInput = number | string;

/** The Reps or Time option of a set row's type toggle. */
export function setMode(scope: Locator, set: number, mode: 'reps' | 'time') {
  return scope
    .getByRole('radiogroup', {name: `Set ${set} type`})
    .getByRole('radio', {name: mode === 'reps' ? 'Reps' : 'Time'});
}

/**
 * Fills an exercise form's set rows, adding or removing rows to match.
 * A weight, when given, goes on every set.
 */
export async function fillSets(
  scope: Locator,
  sets: readonly SetInput[],
  weight?: number,
) {
  const rows = scope.getByRole('button', {name: /^Remove set \d+$/});
  for (const [index, set] of sets.entries()) {
    if ((await rows.count()) <= index) {
      await scope.getByRole('button', {name: 'Add set'}).click();
    }
    const label = `Set ${index + 1}`;
    const mode = typeof set === 'number' ? 'reps' : 'time';
    await setMode(scope, index + 1, mode).check();
    await scope.getByLabel(`${label} ${mode}`).fill(String(set));
    if (weight !== undefined) {
      await scope.getByLabel(`${label} weight`).fill(String(weight));
    }
  }
  for (let count = await rows.count(); count > sets.length; count--) {
    await scope.getByRole('button', {name: `Remove set ${count}`}).click();
  }
}

/** The same reps or time, repeated for each set. */
export function repeat(set: SetInput, sets: number): SetInput[] {
  return Array.from({length: sets}, () => set);
}

export function dialog(page: Page, label: string) {
  return page.getByRole('dialog', {name: label});
}

export type QuickLogPanel = 'food' | 'body';

/** The dashboard's button for a quick-log dialog. */
export function quickLogButton(page: Page, panel: QuickLogPanel) {
  // Named after what the dialog asks for: more than weight once metrics are tracked.
  const name = panel === 'food' ? 'Log food' : /^Log (weight|measurements)$/;
  return page.getByRole('button', {name, exact: true});
}

/** Opens a dashboard quick-log dialog. The page must be on /dashboard. */
export async function openQuickLog(page: Page, panel: QuickLogPanel) {
  await quickLogButton(page, panel).click();
  const panelDialog = dialog(page, `Log ${panel}`);
  await panelDialog.waitFor();
  return panelDialog;
}

/** Opens the Exercise page, where exercise is logged. */
export async function openExercisePage(page: Page) {
  await page.goto('/exercise');
  const main = page.locator('[data-exercise-page]');
  await main.waitFor();
  return main;
}

/** The Exercise page's pop-up for something that isn't in the plan. */
export async function openAddExtra(page: Page) {
  const main = await openExercisePage(page);
  await main.getByRole('button', {name: 'Add extra'}).click();
  const popUp = dialog(page, 'Add extra');
  await popUp.waitFor();
  return popUp;
}

type NutrientLabel = 'Calories' | 'Protein' | 'Carbs' | 'Fat' | 'Saturated fat';

function nutrientBlock(page: Page, label: NutrientLabel) {
  return card(page, "Today's progress").locator(`[data-nutrient="${label}"]`);
}

/** The calorie ring on "Today's progress". */
export function calorieSummary(page: Page) {
  const block = nutrientBlock(page, 'Calories');
  return {
    remaining: block.locator('[data-remaining]'),
    caption: block.locator('[data-caption]'),
    amount: block.locator('[data-amount]'),
  };
}

/** A nutrient's bar on "Today's progress". */
export function nutrientBar(page: Page, label: Exclude<NutrientLabel, 'Calories'>) {
  const block = nutrientBlock(page, label);
  return {
    amount: block.locator('[data-amount]'),
    /** "Goal reached" or how far over; absent otherwise. */
    status: block.locator('[data-status]'),
  };
}

/** The dashboard's "This week" card, showing one of its charts. */
export async function weekChart(
  page: Page,
  view: 'Calories' | 'Protein' | 'Exercise' | 'Weight',
) {
  const week = card(page, 'This week');
  await week.getByRole('radio', {name: view}).check();
  return week;
}

/** Opens the header's account menu, with the profile link and Sign out. */
export async function openAccountMenu(page: Page) {
  await page.locator('header').getByRole('button', {name: 'Account'}).click();
}

export function exerciseProgress(page: Page) {
  return page.getByRole('progressbar', {name: 'Exercise plan completed'});
}

/** Rows of a Logs page list (food or exercise), filtered by entry name. */
export function logRow(page: Page, name: string) {
  return page
    .getByRole('listitem')
    .filter({has: page.getByText(name, {exact: true})});
}

/** Opens a planned exercise's log form: Start, then Just log it, no workout. */
export async function logPlanned(scope: Locator, name: string) {
  await scope.getByRole('button', {name: `Start ${name}`}).click();
  await card(scope, name).getByRole('button', {name: 'Just log it'}).click();
}
