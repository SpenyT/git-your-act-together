import { test, expect } from './fixtures.js';
import { watchSaves } from './saves.js';

const soon = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

test('archiving a project takes it and everything inside it out of every view, and Undo or Restore brings it back', async ({ account: { page, db } }) => {
	const top = { id: crypto.randomUUID(), code: 'ARCH 1', name: 'Shelved' };
	const sub = { id: crypto.randomUUID(), code: 'LABS', name: 'Labs', parent_id: top.id };
	const keep = { id: crypto.randomUUID(), code: 'KEEP 1', name: 'Kept' };
	expect((await db.from('projects').insert([top, sub, keep])).error).toBeNull();
	const item = (project_id: string, title: string) => ({ project_id, title, est_minutes: 60, difficulty: 2, due_at: soon(4) });
	expect((await db.from('items').insert([item(sub.id, 'Lab report'), item(keep.id, 'Essay')])).error).toBeNull();
	const saved = watchSaves(page);

	const deadlines = page.getByRole('region', { name: 'Deadlines' });
	await page.goto('/');
	await expect(deadlines.getByText('Lab report')).toBeVisible();

	// archived from its page, then gone from the list (shown as a list, so what is inside shows too)
	await page.goto('/organize/projects/arch-1');
	await page.getByRole('button', { name: 'Archive ARCH 1' }).click();
	await expect(page.getByRole('status')).toContainText('Archived “ARCH 1”');
	await page.getByRole('navigation', { name: 'Projects' }).getByRole('link', { name: 'Projects' }).click();
	await page.getByRole('button', { name: 'List', exact: true }).click();
	await expect(page.getByRole('link', { name: /^KEEP 1\b/ })).toBeVisible();
	await expect(page.getByRole('link', { name: /^ARCH 1\b/ })).toHaveCount(0);
	await expect(page.getByRole('link', { name: /^LABS\b/ })).toHaveCount(0); // inside it, so archived with it

	// Undo puts it back, Ctrl+Y archives it again
	await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
	await expect(page.getByRole('link', { name: /^LABS\b/ })).toBeVisible();
	await page.keyboard.press('Control+y');
	await expect(page.getByRole('link', { name: /^ARCH 1\b/ })).toHaveCount(0);
	await saved();

	// gone from Today, the board and the timeline, and it stays gone after a reload
	await page.goto('/');
	await expect(deadlines.getByText('Essay')).toBeVisible();
	await expect(deadlines.getByText('Lab report')).toHaveCount(0);
	await page.goto('/board');
	await expect(page.getByText('Essay').first()).toBeVisible();
	await expect(page.getByText('Lab report')).toHaveCount(0);
	await page.goto('/timeline');
	await expect(page.getByText('Essay').first()).toBeVisible();
	await expect(page.getByText('Lab report')).toHaveCount(0);

	// Organize lists it under Archived, and Restore brings it all back
	await page.goto('/organize/projects');
	const shelf = page.getByRole('group').filter({ has: page.getByRole('heading', { name: 'Archived' }) });
	await page.getByRole('heading', { name: 'Archived' }).click();
	await expect(shelf.getByText('Shelved')).toBeVisible();
	await shelf.getByRole('button', { name: 'Restore' }).click();
	await expect(page.getByRole('link', { name: /^LABS\b/ })).toBeVisible();
	await saved();
	await page.goto('/');
	await expect(deadlines.getByText('Lab report')).toBeVisible();
});

test('an item archived from its sheet leaves Today and is listed under Archived', async ({ account: { page, db } }) => {
	const p = { id: crypto.randomUUID(), code: 'ITEM 1', name: 'Items' };
	expect((await db.from('projects').insert(p)).error).toBeNull();
	expect((await db.from('items').insert({ project_id: p.id, title: 'Optional reading', est_minutes: 30, difficulty: 2, due_at: soon(3) })).error).toBeNull();
	const saved = watchSaves(page);
	await page.goto('/');
	const deadlines = page.getByRole('region', { name: 'Deadlines' });
	await deadlines.getByRole('button', { name: 'Optional reading' }).first().click();
	await page.getByRole('dialog', { name: 'Edit item' }).getByRole('button', { name: 'Archive' }).click();
	await expect(deadlines.getByText('Optional reading')).toHaveCount(0);
	await saved();
	await page.goto('/organize/projects');
	await page.getByRole('heading', { name: 'Archived' }).click();
	await expect(page.getByText('Optional reading')).toBeVisible();
	expect((await db.from('items').select('archived').single()).data?.archived).toBe(true);
});
