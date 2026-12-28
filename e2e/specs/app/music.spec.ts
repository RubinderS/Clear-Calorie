import {test, expect} from '../../fixtures/test';
import {seedExerciseGoal} from '../../fixtures/db';
import {openQuickLog} from '../../fixtures/ui';

const TRACKS = ['House', 'Techno', 'Disco', 'Hip hop', 'Dance', 'Calm'];

test('MU-01 the Music button opens every track, and plays, switches and stops them', async ({
  authedPage: page,
}) => {
  await page.goto('/dashboard');
  await page.getByRole('button', {name: 'Music', exact: true}).click();
  const panel = page.getByRole('region', {name: 'Music'});
  const track = (name: string) => panel.getByRole('button', {name, exact: true});
  await expect(panel.locator('[aria-pressed]')).toHaveText(TRACKS);

  await track('House').click();
  await expect(track('House')).toHaveAttribute('aria-pressed', 'true');
  await expect(track('House')).toHaveAttribute('aria-busy', 'false');

  // Only the last one picked plays, however quickly they're clicked.
  await track('Techno').click();
  await track('Calm').click();
  await expect(track('Calm')).toHaveAttribute('aria-busy', 'false');
  await expect(panel.locator('[aria-pressed=true]')).toHaveText(['Calm']);

  // Closed, it carries on, on other pages too.
  await panel.getByRole('button', {name: 'Hide music'}).click();
  const playing = page.getByRole('button', {name: 'Music, Calm playing'});
  await expect(playing).toBeFocused();
  await page.locator('header nav').getByRole('link', {name: 'Foods'}).click();
  await expect(page).toHaveURL('/foods');
  await playing.click();
  await track('Calm').click();
  await expect(panel.locator('[aria-pressed=true]')).toHaveCount(0);
  await panel.getByRole('button', {name: 'Hide music'}).click();
  await expect(page.getByRole('button', {name: 'Music', exact: true})).toBeVisible();
});

test("MU-02 a picked track and a guided workout's music never play together", async ({
  authedPage: page,
  db,
  user,
}) => {
  await seedExerciseGoal(db, user.id, {name: 'Press', sets: 2, reps: 8});
  await page.goto('/dashboard');
  const dialog = await openQuickLog(page, 'exercise');
  await dialog.getByRole('button', {name: 'Big screen'}).click();
  const frame = dialog.locator('[data-big-screen]');
  await frame.getByRole('button', {name: 'Music', exact: true}).click();
  const panel = frame.getByRole('region', {name: 'Music'});
  const house = panel.getByRole('button', {name: 'House', exact: true});
  await house.click();
  await expect(house).toHaveAttribute('aria-busy', 'false');
  await panel.getByRole('button', {name: 'Hide music'}).click();

  // A workout with its music off leaves the picked track playing.
  await frame.getByRole('button', {name: 'Start Press'}).click();
  const workout = frame.locator('[data-workout]');
  await workout.getByRole('radio', {name: 'Off'}).click();
  await workout.getByRole('button', {name: 'Start 2 sets'}).click();
  await expect(workout.getByTestId('step-label')).toHaveText('Set 1 of 2');
  await expect(frame.getByRole('button', {name: 'Music, House playing'})).toBeVisible();

  // Turning the workout's own on takes over.
  await workout.getByRole('button', {name: 'Music off'}).click();
  await expect(frame.getByRole('button', {name: 'Music', exact: true})).toBeVisible();
  const own = workout.getByRole('button', {name: /^Music(:| on)/});
  await expect(own).toHaveAttribute('aria-pressed', 'true');

  // And picking a track turns that off, but not for the next workout.
  await frame.getByRole('button', {name: 'Music', exact: true}).click();
  await house.click();
  await expect(workout.getByRole('button', {name: 'Music off'})).toBeVisible();
  await expect(house).toHaveAttribute('aria-pressed', 'true');
  expect(
    await page.evaluate(() => localStorage.getItem('clearcalorie:workout-prefs')),
  ).toBe(JSON.stringify({cues: 'off', music: true}));
});

test('MU-03 phones have the timer and music buttons, clear of the page @mobile', async ({
  authedPage: page,
}) => {
  await page.goto('/dashboard');
  const timer = page.getByRole('button', {name: 'Timer', exact: true});
  const music = page.getByRole('button', {name: 'Music', exact: true});
  await expect(timer).toBeInViewport({ratio: 1});
  await expect(music).toBeInViewport({ratio: 1});

  // Scrolled to the end, the page's content stops above them.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const contentEnd = async () => {
    const box = (await page.locator('main > div').boundingBox())!;
    return box.y + box.height;
  };
  await expect
    .poll(async () => (await contentEnd()) <= (await timer.boundingBox())!.y)
    .toBe(true);

  // Both panels fit on the screen together, and work.
  await timer.tap();
  await music.tap();
  const timerPanel = page.getByRole('region', {name: 'Timer'});
  const musicPanel = page.getByRole('region', {name: 'Music'});
  await timerPanel.getByRole('button', {name: 'Start a 60 second timer'}).tap();
  await musicPanel.getByRole('button', {name: 'Dance'}).tap();
  await expect(timerPanel).toBeInViewport({ratio: 1});
  await expect(musicPanel).toBeInViewport({ratio: 1});
  await musicPanel.getByRole('button', {name: 'Hide music'}).tap();
  await expect(page.getByRole('button', {name: 'Music, Dance playing'})).toBeVisible();
});
