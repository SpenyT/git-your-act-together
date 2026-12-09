import { test, expect } from './fixtures.js';

const at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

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
