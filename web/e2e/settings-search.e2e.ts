import { expect, test } from './fixtures';

// The box on Settings finds a card by the words on it: a setting's name, its hint, or what people would type for it.
test('settings search finds the encryption, devices and assistants cards by what is on them', async ({ signedIn: page }) => {
	await page.goto('/settings');
	const search = page.getByRole('searchbox');
	for (const [query, card] of [
		['passkey', 'vault'],
		['backup', 'vault'],
		['recovery', 'vault'],
		['fingerprint', 'vault'],
		['connector', 'apps'],
		['claude', 'apps'],
		['copy', 'apps'],
		['stolen', 'devices'],
		['sign out everywhere', 'devices']
	] as const) {
		await search.fill(query);
		await expect(page.locator(`#set-${card}`), query).toBeVisible();
	}
	await search.fill('zzzzz');
	await expect(page.getByRole('status')).toContainText('zzzzz');
	await expect(page.locator('#set-vault')).toHaveCount(0);
});

// Under Settings in the sidebar, each group jumps to its first card, even past a search that hid it.
test('the sidebar groups under Settings jump to their card', async ({ signedIn: page }) => {
	await page.setViewportSize({ width: 1280, height: 600 });
	await page.goto('/settings');
	await page.getByRole('searchbox').fill('zzzzz');
	await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Privacy & security' }).click();
	await expect(page.locator('#set-vault')).toBeInViewport();
});

// The sidebar lights the group at the top of the page as you scroll.
test('the sidebar lights the Settings group you are scrolled to', async ({ signedIn: page }) => {
	await page.setViewportSize({ width: 1280, height: 600 });
	await page.goto('/settings');
	const nav = page.getByRole('navigation', { name: 'Main' });
	await expect(nav.getByRole('link', { name: 'Schedule' })).toHaveAttribute('aria-current', 'location');
	await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Connected assistants' }).click();
	await expect(nav.getByRole('link', { name: 'Connected assistants' })).toHaveAttribute('aria-current', 'location');
	// The page glides to the clicked card; a wheel flick during the glide is cut short, so flick until it lands.
	await expect(async () => {
		await page.mouse.wheel(0, 100000);
		await expect(nav.getByRole('link', { name: 'Account', exact: true })).toHaveAttribute('aria-current', 'location', { timeout: 1000 });
	}).toPass();
});
