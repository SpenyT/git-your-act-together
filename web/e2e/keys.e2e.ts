import { test, expect, addFirstItem } from './fixtures.js';

const line = (page: import('@playwright/test').Page) => page.getByRole('combobox', { name: /Commit a deadline/ });
const blur = (page: import('@playwright/test').Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

test('? lists the shortcuts, G then a letter goes to a page, C goes to the commit bar', async ({ signedIn: page }) => {
	await page.keyboard.press('?');
	const list = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
	await expect(list).toBeVisible();
	await expect(list).toContainText('Go to the commit bar');
	await expect(list).toContainText('Timeline');
	await page.keyboard.press('Escape');
	await expect(list).toBeHidden();

	await page.keyboard.press('g');
	await page.keyboard.press('t');
	await expect(page.getByRole('heading', { name: 'Timeline', level: 1 })).toBeVisible();
	await page.keyboard.press('g');
	await page.keyboard.press('s');
	await expect(page).toHaveURL(/\/study/);
	await page.keyboard.press('g');
	await page.keyboard.press('h');
	await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();

	// from another page, C lands on the commit bar with the keyboard in it
	await page.keyboard.press('g');
	await page.keyboard.press('c');
	await expect(page).toHaveURL(/\/calendar/);
	await page.keyboard.press('c');
	await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
	await expect(line(page)).toBeFocused();

	// capital letters count too (Caps Lock, or Shift held): Shift pressed on its own does not cancel the G
	await blur(page); // the commit bar still has the keyboard
	await page.keyboard.down('Shift'); // a real ? is the Shift key going down, then the ? key
	await page.keyboard.press('?');
	await page.keyboard.up('Shift');
	await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
	await page.keyboard.press('Escape');
	await page.keyboard.press('Shift+G');
	await page.keyboard.press('Shift+T');
	await expect(page.getByRole('heading', { name: 'Timeline', level: 1 })).toBeVisible();
	await page.keyboard.press('Shift+G');
	await page.keyboard.press('Shift+H');
	await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
	await page.keyboard.press('g');
	await page.keyboard.press('i');
	await expect(page).toHaveURL(/\/import/);
	await page.keyboard.press('g');
	await page.keyboard.press('h');
	await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
	await page.keyboard.press('c');
	await expect(line(page)).toBeFocused();

	// the keys are just letters while typing
	await page.keyboard.type('gt n?/c');
	await expect(line(page)).toHaveValue('gt n?/c');
	await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
	await expect(page.getByRole('dialog')).toHaveCount(0);

	// and / works as C does
	await line(page).fill('');
	await blur(page);
	await page.keyboard.press('/');
	await expect(line(page)).toBeFocused();
});

test('Ctrl+Z takes back the last thing done and Ctrl+Y does it again', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	const deadlines = page.getByRole('region', { name: 'Deadlines' });
	await line(page).fill('"Lab 6" 1h');
	await line(page).press('Enter');
	await expect(deadlines.getByRole('button', { name: 'Lab 6' }).first()).toBeVisible();

	// while typing, Ctrl+Z is the field's own
	await line(page).fill('half a thought');
	await page.keyboard.press('Control+z');
	await expect(deadlines.getByRole('button', { name: 'Lab 6' }).first()).toBeVisible();
	await line(page).fill('');
	await blur(page);

	await page.keyboard.press('Control+z');
	await expect(deadlines.getByRole('button', { name: 'Lab 6' })).toHaveCount(0);
	await expect(page.getByRole('status')).toContainText('Undone');
	// its toast offers to put it back
	await expect(page.getByRole('status').getByRole('button', { name: 'Redo' })).toBeVisible();

	await page.keyboard.press('Control+y');
	await expect(deadlines.getByRole('button', { name: 'Lab 6' }).first()).toBeVisible();
	await page.keyboard.press('Control+z');
	await expect(deadlines.getByRole('button', { name: 'Lab 6' })).toHaveCount(0);
	await page.keyboard.press('Control+Shift+z');
	await expect(deadlines.getByRole('button', { name: 'Lab 6' }).first()).toBeVisible();

	// nothing left to redo
	await page.keyboard.press('Control+y');
	await expect(page.getByRole('status')).toContainText('Nothing to redo');
});
