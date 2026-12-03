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
