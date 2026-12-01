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
	page.once('dialog', (d) => void d.accept());
	await page.getByRole('region', { name: 'Deadlines' }).getByRole('button', { name: 'Midterm 2' }).first().click();
	await page.getByRole('dialog', { name: 'Edit item' }).getByRole('button', { name: 'Delete' }).click();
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
