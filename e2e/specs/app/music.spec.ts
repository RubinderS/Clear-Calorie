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

  // Picking a track closes the list, back to the button that names it.
  await track('House').click();
  await expect(panel).toHaveCount(0);
  const house = page.getByRole('button', {name: 'Music, House playing'});
  await expect(house).toBeFocused();
  await expect(house).toHaveAttribute('aria-busy', 'false');

  // Only the last one picked plays, however quickly they're clicked.
  await house.click();
  await expect(track('House')).toHaveAttribute('aria-pressed', 'true');
  await track('Techno').click();
  await page.getByRole('button', {name: 'Music, Techno playing'}).click();
  await track('Calm').click();
  const playing = page.getByRole('button', {name: 'Music, Calm playing'});
  await expect(playing).toHaveAttribute('aria-busy', 'false');
  await playing.click();
  await expect(panel.locator('[aria-pressed=true]')).toHaveText(['Calm']);
  await panel.getByRole('button', {name: 'Hide music'}).click();
  await expect(playing).toBeFocused();

  // It carries on, on other pages too, until stopped, which leaves the list open.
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
  const playing = frame.getByRole('button', {name: 'Music, House playing'});
  await expect(playing).toHaveAttribute('aria-busy', 'false');

  // A workout with its music off leaves the picked track playing.
  await frame.getByRole('button', {name: 'Start Press'}).click();
  const workout = frame.locator('[data-workout]');
  await workout.getByRole('radio', {name: 'Off'}).click();
  await workout.getByRole('button', {name: 'Start 2 sets'}).click();
  await expect(workout.getByTestId('step-label')).toHaveText('Set 1 of 2');
  await expect(playing).toBeVisible();

  // Turning the workout's own on takes over.
  await workout.getByRole('button', {name: 'Music off'}).click();
  await expect(frame.getByRole('button', {name: 'Music', exact: true})).toBeVisible();
  const own = workout.getByRole('button', {name: /^Music(:| on)/});
  await expect(own).toHaveAttribute('aria-pressed', 'true');

  // And picking a track turns that off, but not for the next workout.
  await frame.getByRole('button', {name: 'Music', exact: true}).click();
  await house.click();
  await expect(workout.getByRole('button', {name: 'Music off'})).toBeVisible();
  await expect(playing).toBeVisible();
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

  // Both panels fit on the screen together, and close once they start something.
  await timer.tap();
  await music.tap();
  const timerPanel = page.getByRole('region', {name: 'Timer'});
  const musicPanel = page.getByRole('region', {name: 'Music'});
  await expect(timerPanel).toBeInViewport({ratio: 1});
  await expect(musicPanel).toBeInViewport({ratio: 1});
  await timerPanel.getByRole('button', {name: 'Start a 60 second timer'}).tap();
  await expect(timerPanel).toHaveCount(0);
  await expect(page.getByRole('button', {name: /^Timer, \d+ seconds left$/})).toBeVisible();
  await expect(musicPanel).toBeVisible();
  await musicPanel.getByRole('button', {name: 'Dance'}).tap();
  await expect(musicPanel).toHaveCount(0);
  await expect(page.getByRole('button', {name: 'Music, Dance playing'})).toBeVisible();
});

test('MU-04 the timer closes when started or resumed, and stays open for changes', async ({
  authedPage: page,
}) => {
  await page.goto('/dashboard');
  await page.getByRole('button', {name: 'Timer', exact: true}).click();
  const panel = page.getByRole('region', {name: 'Timer'});
  await panel.getByRole('button', {name: 'Start a 60 second timer'}).click();
  await expect(panel).toHaveCount(0);
  const counting = page.getByRole('button', {name: /^Timer, \d+ seconds left$/});
  await expect(counting).toBeFocused();

  await counting.click();
  await panel.getByRole('button', {name: '5 seconds more'}).click();
  await panel.getByRole('button', {name: 'Pause timer'}).click();
  await expect(panel.getByText('Paused')).toBeVisible();
  await panel.getByRole('button', {name: 'Resume timer'}).click();
  await expect(panel).toHaveCount(0);

  await counting.click();
  await panel.getByRole('button', {name: 'Clear timer'}).click();
  await expect(panel).toBeVisible();
});

test("MU-05 a track that can't load reopens the list to say so", async ({authedPage: page}) => {
  await page.goto('/dashboard');
  // The page is loaded, so the only scripts left to fetch are the music's.
  await page.waitForLoadState('networkidle');
  await page.route('**/_next/static/**/*.js*', (route) => route.abort());
  await page.getByRole('button', {name: 'Music', exact: true}).click();
  const panel = page.getByRole('region', {name: 'Music'});
  await panel.getByRole('button', {name: 'House', exact: true}).click();
  await expect(panel.getByRole('alert')).toHaveText("Couldn't play that track. Try again.");
});
