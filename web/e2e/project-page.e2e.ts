import { test, expect } from './fixtures.js';
import { watchSaves } from './saves.js';

test('a project opens at its codes, an old link still finds it after a rename, and items are added on its page', async ({ account: { page, db } }) => {
	const math = { id: crypto.randomUUID(), code: 'MATH 221', name: 'Linear Algebra' };
	const labs = { id: crypto.randomUUID(), code: 'Labs', name: 'Labs', parent_id: math.id };
	expect((await db.from('projects').insert([math, labs])).error).toBeNull();
	const saved = watchSaves(page);

	// from the list (cards) to the page
	await page.goto('/organize/projects');
	await page.getByRole('link', { name: /^MATH 221\b/ }).click();
	await expect(page).toHaveURL(/\/organize\/projects\/math-221$/);
	await expect(page.getByRole('heading', { level: 1 })).toContainText('MATH 221');
	await expect(page.locator('a[aria-current="location"]')).toHaveText('Projects'); // still lit in the side menu
	await page.getByRole('link', { name: /^Labs\b/ }).click();
	await expect(page).toHaveURL(/\/organize\/projects\/math-221\/labs$/);

	// add an item with the plain row: it shows on the page and is saved with its hours
	await page.getByLabel('New item').fill('Lab report 3');
	await page.getByLabel('Hours').fill('1.5');
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Lab report 3' })).toBeVisible();
	await page.getByRole('checkbox', { name: 'Mark Lab report 3 done' }).check();
	await saved();
	const { data: items } = await db.from('items').select('title, est_minutes, project_id, done_at');
	expect(items?.map((i) => [i.title, i.est_minutes, i.project_id, !!i.done_at])).toEqual([['Lab report 3', 90, labs.id, true]]);

	// renamed elsewhere: the old address opens it and is put right
	expect((await db.from('projects').update({ code: 'MATH 222' }).eq('id', math.id)).error).toBeNull();
	await page.goto('/organize/projects/math-221/labs');
	await expect(page).toHaveURL(/\/organize\/projects\/math-222\/labs$/);
	await expect(page.getByRole('navigation', { name: 'Projects' }).getByRole('link', { name: 'MATH 222' })).toBeVisible();

	// nothing there
	await page.goto('/organize/projects/no-such-thing');
	await expect(page.getByText('No project at this address.')).toBeVisible();
});

test('Edit picks projects in the list, and archiving them is one undo', async ({ account: { page, db } }) => {
	const p = (code: string) => ({ id: crypto.randomUUID(), code, name: code.toLowerCase() });
	expect((await db.from('projects').insert([p('ONE'), p('TWO'), p('THREE')])).error).toBeNull();
	await page.goto('/organize/projects');
	await page.getByRole('button', { name: 'List', exact: true }).click();
	await page.getByRole('button', { name: 'Edit', exact: true }).click();
	await page.getByRole('checkbox', { name: 'Select ONE' }).check();
	await page.getByRole('checkbox', { name: 'Select TWO' }).check();
	const bar = page.getByRole('toolbar', { name: '2 selected' });
	await bar.getByRole('button', { name: 'Archive' }).click();
	await expect(page.getByRole('link', { name: /^ONE\b/ })).toHaveCount(0);
	await expect(page.getByRole('link', { name: /^TWO\b/ })).toHaveCount(0);
	await expect(page.getByRole('link', { name: /^THREE\b/ })).toBeVisible();

	await page.keyboard.press('Control+z'); // both at once
	await expect(page.getByRole('link', { name: /^ONE\b/ })).toBeVisible();
	await expect(page.getByRole('link', { name: /^TWO\b/ })).toBeVisible();
});

test('the list finds a project inside another, and sorts by what is left', async ({ account: { page, db } }) => {
	const top = { id: crypto.randomUUID(), code: 'TOP', name: 'Top' };
	const deep = { id: crypto.randomUUID(), code: 'DEEP', name: 'Needle', parent_id: top.id };
	const other = { id: crypto.randomUUID(), code: 'OTHER', name: 'Other' };
	expect((await db.from('projects').insert([top, deep, other])).error).toBeNull();
	const item = (project_id: string, est_minutes: number) => ({ project_id, title: `w${est_minutes}`, est_minutes, difficulty: 2 });
	expect((await db.from('items').insert([item(deep.id, 60), item(other.id, 600)])).error).toBeNull();
	await page.goto('/organize/projects');
	await page.getByRole('button', { name: 'List', exact: true }).click();

	await page.getByRole('button', { name: 'Left', exact: true }).click();
	const codes = page.getByRole('row').getByRole('link');
	await expect(codes.first()).toHaveAccessibleName(/^OTHER\b/);

	await page.getByRole('searchbox', { name: 'Find a project' }).fill('needle');
	await expect(codes).toHaveCount(2); // the match and the project it sits in
	await expect(page.getByRole('link', { name: /^OTHER\b/ })).toHaveCount(0);
});
