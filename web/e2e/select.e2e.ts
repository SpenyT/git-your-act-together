import { test, expect, addFirstItem } from './fixtures.js';
import { watchSaves } from './saves.js';

// A long title in a dropdown option must be cut with an ellipsis; the project code must keep its
// own width and never be overlapped by the title.
test('a long title in the Working on list never overlaps its project code', async ({ signedIn: page }) => {
	const saved = watchSaves(page);
	const long = 'Week 4: System architecture, quality attributes and the trade-offs between them in large systems';
	await addFirstItem(page, long, 'SOEN 343');
	await saved(); // a full page load must not outrun the save
	await page.goto('/study');

	await page.getByRole('button', { name: 'Working on' }).click();
	const option = page.getByRole('option').filter({ hasText: 'Week 4' }).first();
	await expect(option).toBeVisible();

	const m = await option.evaluate((el) => {
		const tag = el.querySelector('.tag')!.getBoundingClientRect();
		const label = el.querySelector('.lbl') as HTMLElement;
		const code = el.querySelector('.tag') as HTMLElement;
		return { tagRight: tag.right, labelLeft: label.getBoundingClientRect().left, codeClipped: code.scrollWidth > code.clientWidth + 1, labelCut: label.scrollWidth > label.clientWidth };
	});
	expect(m.codeClipped, 'the project code is not squeezed').toBe(false);
	expect(m.tagRight, 'the code ends before the title starts').toBeLessThanOrEqual(m.labelLeft + 0.5);
	expect(m.labelCut, 'the long title is the part that gets cut').toBe(true);
});
