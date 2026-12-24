import AxeBuilder from '@axe-core/playwright';
import type {Locator, Page} from '@playwright/test';
import {test, expect} from '../../fixtures/test';
import {seedExerciseGoal, seedFood} from '../../fixtures/db';
import {FOOD_ESTIMATE} from '../../mocks/data';
import {openQuickLog} from '../../fixtures/ui';

function coach(page: Page) {
  const panel = page.getByRole('dialog', {name: 'Coach'});
  return {
    panel,
    input: panel.getByRole('textbox', {name: 'Message the coach'}),
    send: panel.getByRole('button', {name: 'Send'}),
    reply: panel.getByTestId('chat-message-assistant'),
    close: panel.getByRole('button', {name: 'Close coach'}),
  };
}

async function ask(page: Page, message: string) {
  const {input} = coach(page);
  await input.fill(message);
  await input.press('Enter');
}

test.describe('desktop drawer', () => {
  test('CHAT-UI-01 answers in the drawer and stays open across pages', async ({
    authedPage: page,
    db,
    user,
  }) => {
    await seedFood(db, user.id, {protein: 30});
    await page.goto('/dashboard');
    await page.getByRole('button', {name: 'Ask coach'}).click();
    const c = coach(page);
    await expect(c.panel).toBeVisible();
    await expect(c.input).toBeFocused();
    await expect(c.panel.getByText('Ask your coach')).toBeVisible();

    await ask(page, '[ai:chat-tool] How was my protein?');
    await expect(c.reply).toHaveText('You logged food on 1 days, averaging 30 g protein.');
    await expect(c.reply.locator('strong')).toHaveText('30 g');

    // The drawer sits beside the page, so the nav still works.
    await page.getByRole('navigation').getByRole('link', {name: 'Logs'}).click();
    await expect(page).toHaveURL(/\/logs/);
    await expect(c.reply).toBeVisible();

    // The full page shows the same chat; the drawer and its button hide there.
    await c.panel.getByRole('link', {name: 'Open full page'}).click();
    await expect(page).toHaveURL(/\/chat\?thread=/);
    await expect(c.panel).toHaveCount(0);
    await expect(page.getByRole('button', {name: 'Ask coach'})).toHaveCount(0);
    await expect(page.getByTestId('chat-message-assistant')).toHaveText(/averaging 30 g/);
    await expect(
      page.getByRole('list', {name: 'Chats'}).getByRole('button', {name: /How was my protein/}).first(),
    ).toBeVisible();
  });

  test('CHAT-UI-07 a reply streaming in the drawer carries on in the full page', async ({
    authedPage: page,
  }) => {
    await page.goto('/dashboard');
    await page.getByRole('button', {name: 'Ask coach'}).click();
    const c = coach(page);
    await ask(page, '[ai:chat-slow] Tell me something');
    await expect(c.reply).toHaveText(/^This reply/);

    await c.panel.getByRole('link', {name: 'Open full page'}).click();
    await expect(page).toHaveURL(/\/chat/);
    const reply = page.getByTestId('chat-message-assistant');
    // Still streaming when the page opened, then finishes without a reload.
    await expect(reply).toHaveText(/^This reply/);
    expect(await reply.textContent()).not.toMatch(/midway\.$/);
    await expect(reply).toHaveText(/can be expanded midway\.$/);
    await expect(page.getByTestId('chat-message-user')).toHaveCount(1);
    await expect(
      page.getByRole('list', {name: 'Chats'}).getByRole('button', {name: /Tell me something/}).first(),
    ).toBeVisible();
  });

  test('CHAT-UI-02 a confirmed proposal shows on the dashboard', async ({
    authedPage: page,
    db,
    user,
  }) => {
    await page.goto('/dashboard');
    await page.getByRole('button', {name: 'Ask coach'}).click();
    await ask(page, '[ai:chat-propose] Log my toast');

    const card = page.getByTestId('chat-action');
    await expect(card).toContainText(FOOD_ESTIMATE.name);
    await expect(card).toContainText(`${FOOD_ESTIMATE.calories} kcal`);
    await expect(card).toContainText(FOOD_ESTIMATE.assumptions);
    await expect(coach(page).reply).toHaveText(
      `I've proposed ${FOOD_ESTIMATE.name} for you to confirm.`,
    );
    expect(await db.foodLog.count({where: {userId: user.id}})).toBe(0);

    await card.getByRole('button', {name: 'Log', exact: true}).click();
    await expect(card.getByText('Logged')).toBeVisible();
    await expect(card.getByRole('button', {name: 'Log', exact: true})).toHaveCount(0);
    expect(await db.foodLog.count({where: {userId: user.id}})).toBe(1);
    // The page behind refreshes with the new entry.
    await expect(page.getByText(String(FOOD_ESTIMATE.calories)).first()).toBeVisible();
  });

  test('CHAT-UI-13 a confirmed food shows on the Foods page', async ({authedPage: page}) => {
    await page.goto('/foods');
    await page.getByRole('button', {name: 'Ask coach'}).click();
    await ask(page, '[ai:chat-save-food] Add these oats to my foods');

    const card = page.getByTestId('chat-action');
    await expect(card).toContainText('Add to your foods');
    await expect(card).toContainText('Rolled oats');
    await expect(card).toContainText('Per 100 g');
    await expect(card).toContainText('380 kcal');
    // Saving a food logs nothing, so the card names no day.
    await expect(card).not.toContainText('today');
    await card.getByRole('button', {name: 'Add', exact: true}).click();
    await expect(card.getByText('Added to your foods')).toBeVisible();
    // The page behind refreshes with the new food.
    await expect(
      page.getByRole('list', {name: 'My foods'}).getByRole('listitem'),
    ).toHaveText([/^Rolled oats\s*Per 100 g\s*380 kcal/]);
  });

  test('CHAT-UI-08 a confirmed plan change updates the exercise plan', async ({
    authedPage: page,
    db,
    user,
  }) => {
    const goal = await seedExerciseGoal(db, user.id, {
      name: 'Bench press',
      sets: 3,
      reps: 8,
      weight: 60,
      days: [1, 4],
    });
    await page.goto('/dashboard');
    await page.getByRole('button', {name: 'Ask coach'}).click();
    await ask(page, '[ai:chat-plan] Bump my bench by 2.5 kg');

    const card = page.getByTestId('chat-action');
    await expect(card).toContainText('Change plan');
    await expect(card).toContainText('Bench press');
    await expect(card).toContainText('3 × 8 @ 60 kg');
    await expect(card).toContainText('3 × 8 @ 62.5 kg');
    await expect(coach(page).reply).toHaveText(
      "I've proposed a change to Bench press for you to confirm.",
    );
    expect((await db.exerciseGoal.findUniqueOrThrow({where: {id: goal.id}})).weight).toBe(60);

    await card.getByRole('button', {name: 'Update', exact: true}).click();
    await expect(card.getByText('Plan updated')).toBeVisible();
    const updated = await db.exerciseGoal.findUniqueOrThrow({where: {id: goal.id}});
    expect(updated).toMatchObject({sets: 3, reps: 8, weight: 62.5, daysMask: goal.daysMask});
  });

  test('CHAT-UI-11 the coach builds a sequence in one proposal', async ({
    authedPage: page,
    db,
    user,
  }) => {
    await page.goto('/dashboard');
    await page.getByRole('button', {name: 'Ask coach'}).click();
    await ask(page, '[ai:chat-sequence] Build me a cardio circuit for Mondays');

    const card = page.getByTestId('chat-action');
    await expect(card).toContainText('Add sequence to plan');
    await expect(card).toContainText('Cardio circuit');
    await expect(card.getByRole('listitem')).toHaveText([
      '1. Jumping jack · 45s',
      'Break 30s',
      '2. Goblet squat · 12 reps',
    ]);
    await expect(coach(page).reply).toHaveText("I've proposed Cardio circuit for you to confirm.");
    expect(await db.exerciseGoal.count({where: {userId: user.id}})).toBe(0);

    await card.getByRole('button', {name: 'Add', exact: true}).click();
    await expect(card.getByText('Added to plan')).toBeVisible();
    const goal = await db.exerciseGoal.findFirstOrThrow({where: {userId: user.id}});
    expect(goal).toMatchObject({name: 'Cardio circuit', type: 'SEQUENCE', daysMask: 2});
    expect(JSON.parse(goal.steps ?? '[]')).toEqual([
      {durationSec: 45, weight: null, name: 'Jumping jack', catalogId: 'jumping-jack', restSec: 0},
      {reps: 12, weight: null, name: 'Goblet squat', catalogId: 'goblet-squat', restSec: 30},
    ]);
  });

  test('CHAT-UI-10 confirmed links rename exercises to built-in ones', async ({
    authedPage: page,
    db,
    user,
  }) => {
    const goal = await seedExerciseGoal(db, user.id, {name: 'Pushups', reps: 15});
    await page.goto('/dashboard');
    await page.getByRole('button', {name: 'Ask coach'}).click();
    await ask(page, '[ai:chat-links] Match my exercises to the built-in ones');

    const card = page.getByTestId('chat-action');
    await expect(card).toContainText('Match to built-in exercises');
    await expect(card).toContainText('Pushups');
    await expect(card).toContainText('Push-up');
    await expect(coach(page).reply).toHaveText("I've proposed matching Pushups to Push-up.");
    expect((await db.exerciseGoal.findUniqueOrThrow({where: {id: goal.id}})).catalogId).toBeNull();

    await card.getByRole('button', {name: 'Link', exact: true}).click();
    await expect(card.getByText('Plan updated')).toBeVisible();
    expect(await db.exerciseGoal.findUniqueOrThrow({where: {id: goal.id}})).toMatchObject({
      name: 'Push-up',
      catalogId: 'push-up',
      reps: 15,
    });
  });

  test('CHAT-UI-09 a plan change is refused once the exercise was edited', async ({
    authedPage: page,
    db,
    user,
  }) => {
    const goal = await seedExerciseGoal(db, user.id, {name: 'Bench press', weight: 60});
    await page.goto('/dashboard');
    await page.getByRole('button', {name: 'Ask coach'}).click();
    await ask(page, '[ai:chat-plan] Bump my bench by 2.5 kg');
    const card = page.getByTestId('chat-action');
    await expect(card.getByRole('button', {name: 'Update', exact: true})).toBeVisible();

    await db.exerciseGoal.update({where: {id: goal.id}, data: {weight: 65}});
    await card.getByRole('button', {name: 'Update', exact: true}).click();
    await expect(card.getByRole('alert')).toHaveText(/changed or removed since/);
    expect((await db.exerciseGoal.findUniqueOrThrow({where: {id: goal.id}})).weight).toBe(65);
    // Still pending, so it can be dismissed.
    await card.getByRole('button', {name: 'Dismiss'}).click();
    await expect(card.getByText('Dismissed')).toBeVisible();
  });

  test('CHAT-UI-03 reopens the last chat and closes with Escape', async ({
    authedPage: page,
  }) => {
    await page.goto('/dashboard');
    await page.getByRole('button', {name: 'Ask coach'}).click();
    await ask(page, 'Hi there');
    await expect(coach(page).reply).toHaveText('Hello from the mock coach.');

    await page.reload();
    // The drawer was open, so it stays open with the same chat.
    await expect(coach(page).reply).toHaveText('Hello from the mock coach.');

    await coach(page).input.press('Escape');
    await expect(coach(page).panel).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('button', {name: 'Ask coach'})).toBeVisible();
    await expect(coach(page).panel).toHaveCount(0);
  });

  test('CHAT-UI-04 the drawer has no serious accessibility violations', async ({
    authedPage: page,
  }) => {
    await page.goto('/dashboard');
    await page.getByRole('button', {name: 'Ask coach'}).click();
    await ask(page, '[ai:chat-propose] Log my toast');
    await expect(page.getByTestId('chat-action')).toBeVisible();
    const {violations} = await new AxeBuilder({page})
      .include('[role="dialog"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .disableRules(['color-contrast'])
      .analyze();
    expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });

  /** Whether `inner` lies wholly within `outer` on screen. */
  async function within(inner: Locator, outer: Locator) {
    const [a, b] = await Promise.all([inner.boundingBox(), outer.boundingBox()]);
    if (!a || !b) return false;
    return (
      a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height
    );
  }

  for (const [width, height] of [[1280, 720], [1920, 1080]]) {
    test(`CHAT-UI-12 the big screen's timer and coach stay inside the card at ${width}x${height}`, async ({
      authedPage: page,
      db,
      user,
    }) => {
      await page.setViewportSize({width, height});
      await seedExerciseGoal(db, user.id, {name: 'Push-up', catalogId: 'push-up', sets: 1, reps: 10});
      await page.goto('/dashboard');
      const panel = await openQuickLog(page, 'exercise');
      await panel.getByRole('button', {name: 'Big screen'}).click();
      const frame = panel.locator('[data-big-screen]');
      const timer = frame.getByRole('button', {name: 'Timer'});
      const askCoach = frame.getByRole('button', {name: 'Ask coach'});

      await frame.getByRole('button', {name: 'Start Push-up'}).click();
      const workout = frame.locator('[data-workout]');
      await expect(workout).toBeVisible();
      for (const button of [timer, askCoach]) {
        await expect.poll(() => within(button, workout)).toBe(true);
      }

      // The log review after it, too, with the coach open beside it.
      await frame.getByRole('button', {name: 'Just log it'}).click();
      const review = frame.locator('[data-log-review]');
      await expect(review).toBeVisible();
      for (const button of [timer, askCoach]) {
        await expect.poll(() => within(button, review)).toBe(true);
      }
      await askCoach.click();
      await expect(frame.getByRole('region', {name: 'Coach'})).toBeVisible();
      await expect.poll(() => within(timer, review)).toBe(true);
    });
  }
});

test.describe('mobile', () => {
  test.use({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});

  test('CHAT-UI-05 the header icon opens a full-screen sheet that Back closes', async ({
    authedPage: page,
  }) => {
    await page.goto('/dashboard');
    await expect(page.getByRole('button', {name: 'Ask coach'})).toBeHidden();
    await page.getByRole('button', {name: 'Open coach'}).click();

    const c = coach(page);
    await expect(c.panel).toBeVisible();
    await expect(page).toHaveURL(/\/dashboard\?coach=1$/);
    const box = await c.panel.boundingBox();
    expect(box).toMatchObject({x: 0, y: 0, width: 390});
    await expect(c.input).toBeInViewport();

    await ask(page, 'Hello');
    await expect(c.reply).toHaveText('Hello from the mock coach.');

    await page.goBack();
    await expect(c.panel).toHaveCount(0);
    await expect(page).toHaveURL(/\/dashboard$/);

    // The close button pops the same history entry.
    await page.getByRole('button', {name: 'Open coach'}).click();
    await expect(c.reply).toHaveText('Hello from the mock coach.');
    await c.close.click();
    await expect(c.panel).toHaveCount(0);
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('CHAT-UI-06 the chat page shows the list, then the conversation', async ({
    authedPage: page,
    api,
  }) => {
    await api.post('/api/chat', {data: {message: 'First question'}});
    await page.goto('/chat');
    await expect(page.getByRole('button', {name: 'Open coach'})).toHaveCount(0);

    const list = page.getByRole('list', {name: 'Chats'});
    const conversation = page.getByRole('region', {name: 'Conversation'});
    await expect(list).toBeVisible();
    await expect(conversation).toBeHidden();

    await list.getByRole('button', {name: /^First question/}).click();
    await expect(conversation).toBeVisible();
    await expect(list).toBeHidden();
    await expect(page.getByTestId('chat-message-assistant')).toHaveText(
      'Hello from the mock coach.',
    );
    await expect(page).toHaveURL(/\/chat\?thread=/);

    await page.getByRole('button', {name: 'All chats'}).click();
    await expect(list).toBeVisible();
  });
});
