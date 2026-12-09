import { test, expect, addFirstItem } from './fixtures.js';

// The shared <Tooltip> (WCAG 2.2 SC 1.4.13: dismissible, hoverable, persistent) and what it must not disturb.

test.use({ viewport: { width: 1600, height: 900 } });

const tip = (page: import('@playwright/test').Page) => page.getByRole('tooltip').filter({ visible: true });

test('focus shows a tooltip, and Esc hides it without moving focus or closing the panel behind it', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await page.keyboard.press('g');
	await page.keyboard.press('b');
	await page.getByRole('region', { name: 'To do' }).getByText('Warm-up').click(); // opens the ticket panel
	const panel = page.getByRole('complementary', { name: 'Warm-up' });
	await expect(panel).toBeVisible();

	const detailed = page.getByRole('button', { name: 'Detailed' });
	await detailed.focus();
	await expect(tip(page)).toHaveText(/Detailed cards/);
	await expect(detailed).toHaveAttribute('aria-describedby', /.+/);

	await page.keyboard.press('Escape'); // the tooltip's, not the panel's
	await expect(tip(page)).toHaveCount(0);
	await expect(detailed).toBeFocused();
	await expect(panel).toBeVisible();

	await page.keyboard.press('Escape'); // nothing left to dismiss: now it is the panel's
	await expect(panel).toBeHidden();
});

test('the pointer can move from the trigger onto the tooltip, and it stays until the pointer leaves', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await page.keyboard.press('g');
	await page.keyboard.press('b');
	const detailed = page.getByRole('button', { name: 'Detailed' });
	await detailed.hover();
	await expect(tip(page)).toBeVisible();

	const box = (await tip(page).boundingBox())!;
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 }); // across the gap
	await page.waitForTimeout(400); // longer than the grace time: no timeout may close it
	await expect(tip(page)).toBeVisible();

	await page.mouse.move(5, 5);
	await expect(tip(page)).toHaveCount(0);
});

test('on the board a card shows its difficulty as dots with the level', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await page.keyboard.press('g');
	await page.keyboard.press('b');
	await page.getByRole('button', { name: 'Detailed' }).click();
	const card = page.getByRole('region', { name: 'To do' }).getByRole('button', { name: /Warm-up/ });

	await card.getByRole('img', { name: /Difficulty/ }).hover();
	const level = tip(page).filter({ hasText: /\d of 5/ });
	await expect(level).toBeVisible();
	await expect(level.locator('.big i')).toHaveCount(5);

});

test('a long press shows it on touch, and a tap elsewhere hides it', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await page.keyboard.press('g');
	await page.keyboard.press('b');
	const detailed = page.getByRole('button', { name: 'Detailed' });
	await detailed.dispatchEvent('pointerdown', { pointerType: 'touch', pointerId: 7, isPrimary: true });
	await page.waitForTimeout(650);
	await expect(tip(page)).toBeVisible();
	await page.mouse.click(5, 5);
	await expect(tip(page)).toHaveCount(0);
});

test('a chart is one tab stop: the arrow keys move between its days and one tooltip follows', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	const days = page.locator('.chart [data-tip]');
	await expect(days).toHaveCount(7);
	await expect(days.locator('xpath=self::*[@tabindex="0"]')).toHaveCount(1);
	await days.first().focus();
	const first = await tip(page).innerText();
	await page.keyboard.press('ArrowRight');
	await expect(days.nth(1)).toBeFocused();
	await expect(tip(page)).toHaveCount(1);
	expect(await tip(page).innerText()).not.toBe(first);
});

test('the invisible file input never takes the pointer, so the browser cannot show its own "No file chosen" tip', async ({ signedIn: page }) => {
	await page.goto('/settings');
	const input = page.locator('input[type=file]');
	await expect(input).toHaveCount(1);
	await expect(input).toHaveCSS('pointer-events', 'none');
	await page.getByText('Import .ics file').hover();
	await expect(tip(page)).toHaveCount(0);
});

test('a tooltip goes when what it points at moves, and comes back on the next focus', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await page.keyboard.press('g');
	await page.keyboard.press('b');
	// focus, not the pointer: a pointer would leave the moved trigger by itself, and the tip with it
	const detailed = page.getByRole('button', { name: 'Detailed' });
	await detailed.focus();
	await expect(tip(page)).toBeVisible();
	await detailed.evaluate((el) => ((el.closest('[role="group"]') as HTMLElement).style.transform = 'translateX(40px)'));
	await expect(tip(page)).toHaveCount(0);
	await expect(detailed).toBeFocused();
	await page.getByRole('group', { name: 'Card size' }).getByRole('button').first().focus();
	await detailed.focus();
	await expect(tip(page).filter({ hasText: /Detailed cards/ })).toBeVisible();
});

test('a tooltip focused as the page fades in stays open (the fade shifts it a few px)', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await page.keyboard.press('g');
	await page.keyboard.press('b');
	// straight away: the page is still moving into place
	await page.getByRole('button', { name: 'New ticket in Doing' }).focus();
	await page.waitForTimeout(700);
	await expect(tip(page)).toHaveText('New ticket in Doing');
});

test('one tooltip element serves every hint on the page, filled in for the one hovered', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await page.keyboard.press('g');
	await page.keyboard.press('b');
	for (const name of ['Simple', 'Detailed', 'New ticket in Doing']) {
		await page.getByRole('button', { name, exact: true }).hover();
		await expect(tip(page)).toHaveCount(1);
	}
	// a modal dialog holds its own (everything outside it is inert), so count the page's only
	await expect(page.locator('[role="tooltip"]:not(dialog [role="tooltip"])')).toHaveCount(1);
});

test('a focused hint is described by its tooltip as soon as it has focus', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await page.keyboard.press('g');
	await page.keyboard.press('b');
	const detailed = page.getByRole('button', { name: 'Detailed' });
	await detailed.focus();
	await expect(detailed).toHaveAccessibleDescription(/Detailed cards/);
});

test('in a modal dialog the pointer can still move onto a tooltip', async ({ signedIn: page }) => {
	await page.keyboard.press('n');
	const dialog = page.getByRole('dialog', { name: 'New item' });
	await expect(dialog).toBeVisible();
	await dialog.locator('.levels label').nth(2).hover();
	await expect(tip(page)).toBeVisible();
	const box = (await tip(page).boundingBox())!;
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 });
	await page.waitForTimeout(400);
	await expect(tip(page)).toBeVisible();
});
