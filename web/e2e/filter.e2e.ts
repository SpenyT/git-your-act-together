import { test, expect } from './fixtures.js';
import type { Page } from '@playwright/test';

// The project filter: "All" and a summary; the summary (or P) opens a palette where every click adds or removes a
// project and it stays open, Ctrl-click (or Ctrl+Enter) shows only one, and the picks sit as tokens on one line.

const palette = (page: Page) => page.getByRole('dialog', { name: 'Pick the projects to show' });
const bar = (page: Page) => page.getByRole('group', { name: 'Show projects' });

test('every click adds or removes, Ctrl-click shows only one, All clears, and it survives a reload', async ({ account: { page, db } }) => {
	const ps = ['ALPHA', 'BETA', 'GAMMA'].map((code) => ({ id: crypto.randomUUID(), code, name: code.toLowerCase() }));
	expect((await db.from('projects').insert(ps)).error).toBeNull();
	const [alpha, beta, gamma] = ps.map((p) => p.id);
	await page.goto('/calendar');
	await expect(bar(page).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');

	await page.keyboard.press('p');
	const pal = palette(page);
	await expect(pal).toBeVisible();
	await expect(pal.getByRole('combobox', { name: 'Find a project' })).toBeFocused();
	await expect(pal.getByText('Showing every project')).toBeVisible();

	// two clicks pick two, and it stays open with a token each, newest last
	const list = pal.getByRole('listbox');
	await list.getByRole('option', { name: /ALPHA/ }).click();
	await list.getByRole('option', { name: /GAMMA/ }).click();
	await expect(pal).toBeVisible();
	await expect(list.getByRole('option', { selected: true })).toHaveCount(2);
	await expect(page).toHaveURL(new RegExp(`c=${alpha}(%2C|,)${gamma}`));
	await expect(pal.locator('.tok')).toHaveText(['ALPHA', 'GAMMA']);
	await expect(pal.getByRole('button', { name: /^Stop showing/ })).toHaveCount(2);
	// the search keeps the focus through the clicks
	await expect(pal.getByRole('combobox')).toBeFocused();

	// a click on a picked one drops it; Enter adds the match and clears the search
	await list.getByRole('option', { name: /ALPHA/ }).click();
	await expect(list.getByRole('option', { selected: true })).toHaveCount(1);
	await page.keyboard.type('bet');
	await page.keyboard.press('Enter');
	await expect(pal.getByRole('combobox')).toHaveValue('');
	await expect(page).toHaveURL(new RegExp(`c=${gamma}(%2C|,)${beta}`));
	// Backspace in the empty search drops the last one
	await page.keyboard.press('Backspace');
	await expect(page).toHaveURL(new RegExp(`c=${gamma}$`));
	// a token's × drops it too
	await pal.getByRole('button', { name: 'Stop showing GAMMA' }).click();
	await expect(page).not.toHaveURL(/c=/);

	// Ctrl-click shows only that one and closes
	await list.getByRole('option', { name: /BETA/ }).click();
	await list.getByRole('option', { name: /ALPHA/ }).click({ modifiers: ['ControlOrMeta'] });
	await expect(pal).toBeHidden();
	await expect(page).toHaveURL(new RegExp(`c=${alpha}$`));
	await expect(bar(page).getByRole('button', { name: 'ALPHA' })).toHaveAttribute('aria-pressed', 'true');
	await expect(bar(page).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'false');

	await page.reload();
	await expect(bar(page).getByRole('button', { name: 'ALPHA' })).toBeVisible();
	// Ctrl+Enter is the keyboard's "only this one"
	await bar(page).getByRole('button', { name: 'ALPHA' }).click();
	await page.keyboard.type('gam');
	await page.keyboard.press('ControlOrMeta+Enter');
	await expect(pal).toBeHidden();
	await expect(page).toHaveURL(new RegExp(`c=${gamma}$`));

	await bar(page).getByRole('button', { name: 'All' }).click();
	await expect(page).not.toHaveURL(/c=/);
	await expect(bar(page).getByRole('button', { name: 'Projects' })).toHaveAttribute('aria-pressed', 'false');
});

test('Esc closes the palette and gives the focus back to the summary', async ({ account: { page, db } }) => {
	const ps = ['ONE', 'TWO'].map((code) => ({ id: crypto.randomUUID(), code, name: code.toLowerCase() }));
	expect((await db.from('projects').insert(ps)).error).toBeNull();
	await page.goto('/board');
	const sum = bar(page).getByRole('button', { name: 'Projects' });
	await sum.click();
	await expect(palette(page)).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(palette(page)).toBeHidden();
	await expect(sum).toBeFocused();
});

test('one-key shortcuts can be turned off: P and N do nothing, Ctrl+K and the buttons still work', async ({ account: { page, db } }) => {
	const ps = ['ONE', 'TWO'].map((code) => ({ id: crypto.randomUUID(), code, name: code.toLowerCase() }));
	expect((await db.from('projects').insert(ps)).error).toBeNull();
	await page.goto('/settings#set-keys');
	const box = page.getByRole('checkbox', { name: 'One-key shortcuts' });
	await expect(box).toBeChecked();
	await box.uncheck();

	await page.goto('/calendar');
	await expect(bar(page)).toBeVisible();
	await page.keyboard.press('p');
	await page.keyboard.press('n');
	await expect(page.locator('dialog[open]')).toHaveCount(0);
	await page.keyboard.press('ControlOrMeta+k');
	await expect(page.getByRole('dialog', { name: 'Search' })).toBeVisible();
	await page.keyboard.press('Escape');
	await bar(page).getByRole('button', { name: 'Projects' }).click();
	await expect(palette(page)).toBeVisible();
	await page.keyboard.press('Escape');

	// and the choice is kept
	await page.reload();
	await page.keyboard.press('p');
	await expect(palette(page)).toBeHidden();
});

test('the filter is there with no project yet, and its palette says so', async ({ account: { page } }) => {
	await page.goto('/calendar');
	await expect(bar(page).getByRole('button', { name: 'All' })).toBeVisible();
	await page.keyboard.press('p');
	await expect(palette(page).getByText('No project matches.')).toBeVisible();
});
