import { test, expect, addFirstItem } from './fixtures.js';
import { watchSaves } from './saves.js';

const line = (page: import('@playwright/test').Page) => page.getByRole('combobox', { name: /Commit a deadline/ });

test('deleting an item can be undone, with its subtasks and what they wait on', async ({ signedIn: page }) => {
	const saved = watchSaves(page);
	await addFirstItem(page, 'Warm-up');
	// a parent with a subtask that waits on the warm-up
	await line(page).fill('"Midterm 2" exam 6h');
	await line(page).press('Enter');
	await line(page).fill('"Lecture 7" 1h in "Midterm 2" after "Warm-up"');
	await line(page).press('Enter');
	const waiting = page.getByRole('region', { name: "Today's plan" }).getByRole('list', { name: 'Waiting on others' });
	await expect(waiting.getByText('after Warm-up')).toBeVisible();

	// delete the parent from its sheet (this takes its subtask with it)
	await page.getByRole('region', { name: 'Deadlines' }).getByRole('button', { name: 'Midterm 2' }).first().click();
	await page.getByRole('dialog', { name: 'Edit item' }).getByRole('button', { name: 'Delete' }).click();
	// it says what else goes before anything does
	const ask = page.getByRole('dialog', { name: 'Delete “Midterm 2”?' });
	await expect(ask).toContainText(/This also removes 1\sitem\./);
	await ask.getByRole('button', { name: 'Delete' }).click();
	await expect(page.getByRole('region', { name: 'Deadlines' }).getByRole('button', { name: 'Midterm 2' })).toHaveCount(0);
	await expect(waiting).toHaveCount(0); // the subtask went too

	// the toast offers Undo, and it brings back the item, the subtask and the wait
	await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
	await expect(page.getByRole('region', { name: 'Deadlines' }).getByRole('button', { name: 'Midterm 2' }).first()).toBeVisible();
	await expect(waiting.getByText('after Warm-up')).toBeVisible();
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('restore: Midterm 2');

	// and it was saved, not just shown
	await saved();
	await page.reload();
	await expect(page.getByRole('region', { name: 'Deadlines' }).getByRole('button', { name: 'Midterm 2' }).first()).toBeVisible();
	await expect(page.getByRole('region', { name: "Today's plan" }).getByRole('list', { name: 'Waiting on others' }).getByText('after Warm-up')).toBeVisible();
});

test('deleting a project says what goes with it, takes it all, and one Undo brings it all back', async ({ account: { page, db } }) => {
	const top = { id: crypto.randomUUID(), code: 'DEL 1', name: 'Doomed' };
	const sub = { id: crypto.randomUUID(), code: 'LABS', name: 'Labs', parent_id: top.id };
	const other = { id: crypto.randomUUID(), code: 'OTHER 1', name: 'Other' };
	expect((await db.from('projects').insert([top, sub, other])).error).toBeNull();
	const lab = crypto.randomUUID();
	const due = new Date(Date.now() + 4 * 86_400_000).toISOString();
	expect((await db.from('items').insert([
		{ id: lab, project_id: sub.id, title: 'Lab report', est_minutes: 60, difficulty: 2, due_at: due },
		{ id: crypto.randomUUID(), project_id: top.id, title: 'Reading', est_minutes: 30, difficulty: 2, due_at: due }
	])).error).toBeNull();
	expect((await db.from('logs').insert({ item_id: lab, date: new Date().toISOString().slice(0, 10), minutes: 90 })).error).toBeNull();
	// something outside waits on the project: that wait goes with it, and comes back
	expect((await db.from('deps').insert({ project_id: other.id, on_project: top.id })).error).toBeNull();
	const saved = watchSaves(page);

	await page.goto('/organize/projects/del-1');
	await page.getByRole('button', { name: 'Delete DEL 1' }).click();
	const ask = page.getByRole('dialog', { name: 'Delete “DEL 1”?' });
	await expect(ask).toContainText(/This also removes 1\ssub-project, 2\sitems, and 1h\s30 of logged work\./);
	await ask.getByRole('button', { name: 'Delete' }).click();
	await expect(page).toHaveURL(/\/organize\/projects$/); // its page is gone, so the list
	await page.getByRole('button', { name: 'List', exact: true }).click();
	await expect(page.getByRole('link', { name: /^DEL 1\b/ })).toHaveCount(0);
	await expect(page.getByRole('link', { name: /^LABS\b/ })).toHaveCount(0);
	await saved();
	expect((await db.from('items').select('id')).data).toEqual([]);

	await page.keyboard.press('Control+z');
	await expect(page.getByRole('link', { name: /^LABS\b/ })).toBeVisible();
	await saved();
	await page.reload();
	await expect(page.getByRole('link', { name: /^LABS\b/ })).toBeVisible();
	expect((await db.from('items').select('title').order('title')).data?.map((i) => i.title)).toEqual(['Lab report', 'Reading']);
	expect((await db.from('logs').select('minutes')).data).toEqual([{ minutes: 90 }]);
	expect((await db.from('deps').select('project_id, on_project')).data).toEqual([{ project_id: other.id, on_project: top.id }]);
});

test('deleting a label asks first, takes it off everything, and Undo puts it back where it was', async ({ account: { page, db } }) => {
	const p = { id: crypto.randomUUID(), code: 'LBL 1', name: 'Labelled' };
	expect((await db.from('projects').insert(p)).error).toBeNull();
	const it = crypto.randomUUID();
	expect((await db.from('items').insert({ id: it, project_id: p.id, title: 'Tagged', est_minutes: 30, difficulty: 2 })).error).toBeNull();
	const label = crypto.randomUUID();
	expect((await db.from('labels').insert({ id: label, name: 'Lab', color: '#3cc8c8' })).error).toBeNull();
	expect((await db.from('item_labels').insert({ item_id: it, label_id: label })).error).toBeNull();
	expect((await db.from('project_labels').insert({ project_id: p.id, label_id: label, cascade: false })).error).toBeNull();
	const saved = watchSaves(page);

	await page.goto('/organize/labels');
	await page.getByRole('button', { name: 'Edit Lab' }).click();
	await page.getByRole('dialog', { name: 'Edit label' }).getByRole('button', { name: 'Delete' }).click();
	const ask = page.getByRole('dialog', { name: 'Delete “Lab”?' });
	await expect(ask).toContainText('It comes off everything it is on.');
	await ask.getByRole('button', { name: 'Delete' }).click();
	await expect(page.getByRole('button', { name: 'Edit Lab' })).toHaveCount(0);
	await saved();
	expect((await db.from('labels').select('id').eq('id', label)).data).toEqual([]);

	await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
	await expect(page.getByRole('button', { name: 'Edit Lab' })).toBeVisible();
	await saved();
	expect((await db.from('item_labels').select('item_id').eq('label_id', label)).data).toEqual([{ item_id: it }]);
	expect((await db.from('project_labels').select('cascade').eq('label_id', label)).data).toEqual([{ cascade: false }]);
});
