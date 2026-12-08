import { test, expect } from './fixtures.js';

const at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

// The project menu used to close on every pick, so choosing two projects took two trips.
test('the project menu stays open while several projects are ticked, and the button says how many', async ({ account: { page, db } }) => {
	const ps = ['ALPHA', 'BETA', 'GAMMA'].map((code) => ({ id: crypto.randomUUID(), code, name: code.toLowerCase() }));
	expect((await db.from('projects').insert(ps)).error).toBeNull();
	await page.goto('/calendar');
	await page.getByRole('button', { name: 'All projects' }).click();
	const menu = page.getByRole('listbox', { name: 'Show projects' });
	await menu.getByRole('option', { name: /ALPHA/ }).click();
	await menu.getByRole('option', { name: /GAMMA/ }).click();
	await expect(menu).toBeVisible();
	await expect(menu.getByRole('option', { selected: true })).toHaveCount(2);
	await expect(page).toHaveURL(new RegExp(`c=${ps[0].id}%2C${ps[2].id}|c=${ps[0].id},${ps[2].id}`));
	await page.keyboard.press('Escape');
	await expect(menu).toBeHidden();
	await expect(page.getByRole('button', { name: '2 projects' })).toBeVisible();
});

test('the calendar shows the month simple or detailed, or as an agenda, and remembers the choice', async ({ account: { page, db } }) => {
	const p = { id: crypto.randomUUID(), code: 'CAL', name: 'Calendar' };
	expect((await db.from('projects').insert(p)).error).toBeNull();
	expect((await db.from('items').insert({ project_id: p.id, title: 'Lab report', due_at: at(3), est_minutes: 120, difficulty: 2 })).error).toBeNull();
	await page.goto('/calendar');

	const views = page.getByRole('group', { name: 'View' });
	const style = page.getByRole('group', { name: 'Month style' });
	await expect(views.getByRole('button', { name: 'Month' })).toHaveAttribute('aria-pressed', 'true');
	await expect(page.locator('.cell .flag', { hasText: 'Lab report' })).toBeVisible();

	// detailed: the deadline sits in its week's lane, each day draws its sessions as bars
	await style.getByRole('button', { name: 'Detailed' }).click();
	await expect(page.locator('.lane .flag', { hasText: 'Lab report' })).toBeVisible();
	await expect(page.locator('.cell .bar').first()).toBeVisible();

	// agenda: a row per day, the deadline as a DUE row
	await views.getByRole('button', { name: 'Agenda' }).click();
	await expect(style).toBeHidden();
	await expect(page.locator('.agenda .due-row', { hasText: 'Lab report' })).toBeVisible();

	await page.reload();
	await expect(page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Agenda' })).toHaveAttribute('aria-pressed', 'true');
	await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Month' }).click();
	await expect(page.getByRole('group', { name: 'Month style' }).getByRole('button', { name: 'Detailed' })).toHaveAttribute('aria-pressed', 'true');
});
