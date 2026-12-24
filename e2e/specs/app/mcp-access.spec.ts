import {test, expect, onNextDialog} from '../../fixtures/test';
import {card} from '../../fixtures/ui';

test.describe('Claude Code access', () => {
  test('MCP-UI-01 create a token, see the command once, revoke it', async ({
    authedPage: page,
    baseURL,
    db,
    user,
  }) => {
    await page.goto('/profile');
    const panel = card(page, 'Claude Code access (MCP)');
    await panel.getByLabel('Token name').fill('Laptop');
    await panel.getByRole('button', {name: 'Create token'}).click();

    const status = panel.getByRole('status');
    await expect(status).toContainText('Token “Laptop” created');
    const token = (await status.locator('code').first().textContent())!;
    expect(token).toMatch(/^cc_/);
    await expect(status.locator('code').nth(1)).toHaveText(
      `claude mcp add --transport http clearcalorie ${baseURL}/api/mcp --header "Authorization: Bearer ${token}"`,
    );

    const row = panel.getByRole('listitem').filter({hasText: 'Laptop'});
    await expect(row).toContainText(`${token.slice(0, 9)}…`);
    await expect(row).toContainText('Never used');
    await expect(row).toContainText('Read-only');

    await panel.getByRole('button', {name: 'Done'}).click();
    await expect(status).toBeHidden();

    const message = onNextDialog(page, 'accept');
    await row.getByRole('button', {name: 'Revoke Laptop'}).click();
    expect(await message).toContain('Revoke "Laptop"?');
    await expect(row).toBeHidden();
    expect(await db.apiToken.count({where: {userId: user.id}})).toBe(0);
  });

  test('MCP-UI-02 a token can be allowed to add foods', async ({authedPage: page, db, user}) => {
    await page.goto('/profile');
    const panel = card(page, 'Claude Code access (MCP)');
    const allow = panel.getByLabel('Let it add foods to my Foods page');
    await expect(allow).not.toBeChecked();
    await panel.getByLabel('Token name').fill('Desktop');
    await allow.check();
    await panel.getByRole('button', {name: 'Create token'}).click();
    await expect(panel.getByRole('listitem').filter({hasText: 'Desktop'})).toContainText(
      'Can add foods',
    );
    // The next one is read-only again unless ticked.
    await expect(allow).not.toBeChecked();
    expect(await db.apiToken.findMany({where: {userId: user.id}})).toEqual([
      expect.objectContaining({name: 'Desktop', canAddFoods: true}),
    ]);
  });
});
