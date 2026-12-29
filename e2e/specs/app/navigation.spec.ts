import {test, expect, onNextDialog} from '../../fixtures/test';
import {openAccountMenu, openQuickLog} from '../../fixtures/ui';

// Whole-class match: inactive links still carry `hover:bg-accent`.
const ACTIVE = /(^|\s)bg-accent(\s|$)/;

const PAGES = [
  {href: '/dashboard', label: 'Dashboard'},
  {href: '/logs', label: 'Logs'},
  {href: '/foods', label: 'Foods'},
  {href: '/exercise', label: 'Exercise'},
];

test('NAV-01 desktop header navigation', async ({authedPage: page}) => {
  await page.goto('/dashboard');
  const nav = page.locator('header nav');
  await expect(nav).toBeVisible();
  await expect(nav.getByRole('link')).toHaveText(PAGES.map((p) => p.label));
  // The other nav, along the bottom, is for phones.
  await expect(page.getByRole('navigation', {name: 'Pages'})).toHaveCount(1);

  for (const {href, label} of PAGES) {
    await nav.getByRole('link', {name: label}).click();
    await expect(page).toHaveURL(href);
    await expect(page.getByRole('heading', {level: 1, name: label})).toBeVisible();
    await expect(nav.getByRole('link', {name: label})).toHaveClass(ACTIVE);
    for (const other of PAGES.filter((p) => p.href !== href)) {
      await expect(nav.getByRole('link', {name: other.label})).not.toHaveClass(ACTIVE);
    }
  }

  await openAccountMenu(page);
  await page.locator('header').getByRole('link', {name: 'Profile'}).click();
  await expect(page).toHaveURL('/profile');
  await expect(page.getByRole('heading', {level: 1, name: 'Profile'})).toBeVisible();
  await expect(page.locator('header').getByRole('link', {name: 'Profile'})).toHaveCount(0);

  await page.locator('header').getByRole('link', {name: /Clear Calorie/}).click();
  await expect(page).toHaveURL('/dashboard');
});

test.describe('Mobile @mobile', () => {
  test('NAV-02 page title and tab bar', async ({authedPage: page}) => {
    await page.goto('/exercise');
    const header = page.locator('header');
    await expect(header.locator('nav')).toBeHidden();
    // The desktop link with the same text is hidden, so look at visible text only.
    await expect(header.getByText('Exercise', {exact: true}).filter({visible: true})).toHaveCount(1);

    const tabs = page.getByRole('navigation', {name: 'Pages'});
    await expect(tabs).toBeInViewport({ratio: 1});
    await expect(tabs.getByRole('link')).toHaveText(PAGES.map((p) => p.label));
    await expect(tabs.getByRole('link', {name: 'Exercise'})).toHaveAttribute('aria-current', 'page');

    await tabs.getByRole('link', {name: 'Logs'}).tap();
    await expect(page).toHaveURL('/logs');
    await expect(tabs.getByRole('link', {name: 'Logs'})).toHaveAttribute('aria-current', 'page');
    await expect(tabs.getByRole('link', {name: 'Exercise'})).not.toHaveAttribute('aria-current');
    await expect(header.getByText('Logs', {exact: true}).filter({visible: true})).toHaveCount(1);

    // The end of a page scrolls clear of the bar.
    await page.goto('/profile');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect
      .poll(async () => {
        const content = (await page.locator('main > div').boundingBox())!;
        return content.y + content.height <= (await tabs.boundingBox())!.y;
      })
      .toBe(true);

    await page.setViewportSize({width: 1024, height: 800});
    await expect(header.locator('nav')).toBeVisible();
    await expect(tabs).toHaveCount(1);
  });

  test('NAV-03 the account menu has the profile and sign out', async ({authedPage: page}) => {
    await page.goto('/dashboard');
    const account = page.getByRole('button', {name: 'Account'});
    const signOut = page.getByRole('button', {name: 'Sign out'});
    await expect(account).toHaveAttribute('aria-expanded', 'false');
    await openAccountMenu(page);
    await expect(account).toHaveAttribute('aria-expanded', 'true');
    await expect(signOut).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(signOut).toHaveCount(0);
    await expect(account).toBeFocused();
    await openAccountMenu(page);
    await page.locator('main').click({position: {x: 5, y: 5}});
    await expect(signOut).toHaveCount(0);

    await openAccountMenu(page);
    await page.getByRole('link', {name: 'Profile'}).click();
    await expect(page).toHaveURL('/profile');
    await expect(signOut).toHaveCount(0);

    await openAccountMenu(page);
    const message = onNextDialog(page, 'accept');
    await signOut.click();
    expect(await message).toBe('Are you sure you want to sign out?');
    await expect(page).toHaveURL('/');
  });

  test.describe('NAV-04 narrow screens', () => {
    test.use({viewport: {width: 360, height: 780}});

    test('no horizontal scrolling on any page or dialog', async ({authedPage: page}) => {
      const overflow = () =>
        page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
      for (const path of [
        '/dashboard',
        '/logs',
        '/logs?tab=exercise',
        '/logs?tab=body',
        '/foods',
        '/exercise',
        '/exercise?plan',
        '/profile',
      ]) {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        expect(await overflow(), path).toBeLessThanOrEqual(0);
      }

      await page.goto('/dashboard');
      for (const panel of ['food', 'body'] as const) {
        const panelDialog = await openQuickLog(page, panel);
        const box = await panelDialog.boundingBox();
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(360);
        expect(
          await panelDialog.evaluate((el) => el.scrollWidth - el.clientWidth),
          panel,
        ).toBeLessThanOrEqual(0);
        await page.keyboard.press('Escape');
      }
    });
  });
});
