import { test, expect } from './fixtures.js';
import { watchSaves } from './saves.js';

test('a new project is made from Search with its items in one go, and Expand takes what was typed to the full page', async ({ account: { page, db } }) => {
	const saved = watchSaves(page);
	await page.goto('/');
	await page.getByRole('button', { name: /^Search/ }).click();
	await page.getByRole('combobox', { name: /Search items/ }).fill('new project');
	await page.getByRole('option', { name: 'New project' }).click();

	const sheet = page.getByRole('dialog', { name: 'New project' });
	await sheet.getByLabel('Project code').fill('MATH 221');
	await sheet.getByLabel('Project name').fill('Linear Algebra');
	// the blank last row opens the next one as soon as it is typed in
	await sheet.getByLabel('Title').last().fill('Problem set 7');
	await sheet.getByLabel('Due').first().fill('2027-01-15');
	await sheet.getByLabel('Hours').first().fill('3');
	await sheet.getByLabel('Title').last().fill('Read chapter 6');
	await expect(sheet.getByLabel('Title')).toHaveCount(3);

	// expand: the same form on a page, with everything still there
	await sheet.getByRole('button', { name: 'Open as a page' }).click();
	await expect(page).toHaveURL(/\/organize\/projects\/new$/);
	await expect(page.getByLabel('Project code')).toHaveValue('MATH 221');
	await expect(page.getByLabel('Title').nth(1)).toHaveValue('Read chapter 6');
	await page.getByRole('button', { name: 'Create project' }).click();
	await expect(page).toHaveURL(/\/organize\/projects\/math-221$/); // the new project's own page
	await saved();

	const { data: projects } = await db.from('projects').select('id, code, name');
	const math = projects?.find((p) => p.code === 'MATH 221');
	expect(math?.name).toBe('Linear Algebra');
	const { data: items } = await db.from('items').select('title, est_minutes, due_at').eq('project_id', math!.id).order('title');
	expect(items?.map((i) => [i.title, i.est_minutes, !!i.due_at])).toEqual([
		['Problem set 7', 180, true],
		['Read chapter 6', 120, false]
	]);
});

test('a sibling with the same code, in any case, is refused', async ({ account: { page, db } }) => {
	expect((await db.from('projects').insert({ code: 'PHIL 101', name: 'Ethics' })).error).toBeNull();
	await page.goto('/organize/projects');
	await page.getByRole('button', { name: 'New project' }).first().click();
	const sheet = page.getByRole('dialog', { name: 'New project' });
	await sheet.getByLabel('Project code').fill('phil 101');
	await expect(sheet.getByRole('alert')).toHaveText('You already have a project with this code.');
	await expect(sheet.getByRole('button', { name: 'Create project' })).toBeDisabled();
});
