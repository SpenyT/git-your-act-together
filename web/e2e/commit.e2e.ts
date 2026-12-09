import { test, expect, addFirstItem, dayFromToday } from './fixtures.js';
import { watchSaves } from './saves.js';

// The commit line on Today, against the real engine and a local Supabase.
const line = (page: import('@playwright/test').Page) => page.getByRole('combobox', { name: /Commit a deadline/ });

test('commits show up in the log with a hash, and subtasks and waits are saved', async ({ signedIn: page }) => {
	const saved = watchSaves(page);
	await addFirstItem(page, 'Warm-up'); // creates the project
	const log = page.getByRole('complementary', { name: 'git log' });
	await expect(log.getByText('add: Warm-up')).toBeVisible();
	await expect(log.locator('.sha').first()).toHaveText(/^[0-9a-f]{7}$/);

	// a parent, then a subtask of it that waits on the warm-up
	await line(page).fill('"Midterm 2" exam 10h dec 20');
	await expect(page.getByText('+ Midterm 2')).toBeVisible();
	await line(page).press('Enter');
	await expect(log.getByText('add: Midterm 2')).toBeVisible();

	await line(page).fill('"Lecture 7" 1h in "Midterm 2" after "Warm-up"');
	const staged = page.locator('.staged');
	await expect(staged).toContainText('in Midterm 2');
	await expect(staged).toContainText('after Warm-up');
	await line(page).press('Enter');
	await expect(log.getByText('add: Lecture 7')).toBeVisible();
	await expect(log.getByText('merge: Warm-up into Lecture 7')).toBeVisible();

	// everything was saved: the same log after a reload, hashes chained newest first
	await saved();
	await page.reload();
	await expect(log.getByText('add: Lecture 7')).toBeVisible();
	const shas = await log.locator('.sha').allTextContents();
	expect(new Set(shas).size).toBe(shas.length);
});

test('what is wrong with the line is said as you type, and blocks the commit', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	const log = page.getByRole('complementary', { name: 'git log' });
	const before = await log.locator('.c').count();

	await line(page).fill('git comit -m "x"');
	await expect(page.locator('.lint .error')).toContainText('git has no command “comit”. Did you mean commit?');
	await expect(page.getByRole('button', { name: /Fix 1 to commit/ })).toBeVisible();
	await line(page).press('Enter');
	expect(await log.locator('.c').count()).toBe(before);

	await line(page).fill('"Study" in "Nope"');
	await expect(page.locator('.lint .error')).toContainText('Can’t find “Nope”');

	await line(page).fill('"Study" 2h dec 20 @test101/night');
	await expect(page.locator('.lint .hint')).toContainText('Creates the project test101/night.');
	await expect(page.getByRole('button', { name: 'Commit', exact: true })).toBeEnabled();
});

test('checkout sets where new commits go and where they land', async ({ signedIn: page }) => {
	const saved = watchSaves(page);
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Lab 5" 1h @test101/labs'); // a path makes the sub-project
	await line(page).press('Enter');
	await line(page).fill('git checkout test101/labs');
	await line(page).press('Enter');
	await expect(page.locator('.head')).toHaveText('(TEST 101/labs)');

	await line(page).fill('"Lab 6" 1h');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' }).getByText('add: Lab 6')).toBeVisible();

	// HEAD survives a reload (it's kept on this device)
	await saved();
	await page.reload();
	await expect(page.locator('.head')).toHaveText('(TEST 101/labs)');
});

test('a first commit makes its project instead of opening the form', async ({ signedIn: page }) => {
	const saved = watchSaves(page);
	const sheet = page.getByRole('dialog', { name: 'New item' });
	// with no projects yet, a project-looking word starts one, and the line says so
	await line(page).fill('"Lab report" 3h MATH221');
	await expect(page.locator('.lint .hint')).toContainText('Creates the project MATH221.');
	await line(page).press('Enter');
	await expect(sheet).toBeHidden();
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('add: Lab report');

	// both were saved: the project and the item are there after a reload
	await saved();
	await page.reload();
	await expect(page.getByRole('region', { name: "Today's plan" }).getByText('MATH221')).toBeVisible();
	await expect(page.getByRole('region', { name: "Today's plan" }).getByRole('checkbox', { name: /Mark Lab report done/ })).toBeVisible();

	// a second project is named on purpose, with @
	await line(page).fill('"Essay" @ENGL110');
	await expect(page.locator('.lint .hint')).toContainText('Creates the project ENGL110.');
	await line(page).press('Enter');
	await expect(sheet).toBeHidden();
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText('add: Essay');
});

test('with no project and no project code, the line says what is missing and never opens the form', async ({ signedIn: page }) => {
	await line(page).fill('Read chapter 4');
	await expect(page.locator('.lint .error')).toContainText('Add a project code, like MATH221');
	await expect(page.getByRole('button', { name: /Fix 1 to commit/ })).toBeVisible();
	await line(page).press('Enter');
	await expect(page.getByRole('dialog', { name: 'New item' })).toBeHidden();
});

test('a mistyped year is caught before it is committed, and the date field refuses it', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Thesis" 2099-10-14');
	await expect(page.locator('.lint .error')).toContainText('more than three years away');
	await expect(page.getByRole('button', { name: /Fix 1 to commit/ })).toBeVisible();

	// the item form has the same limit (the n shortcut ignores keys typed into the line, so use the button)
	await line(page).fill('');
	await page.getByRole('button', { name: /New item|^New$/ }).first().click();
	const due = page.getByRole('dialog', { name: 'New item' }).getByLabel('Due date');
	const max = await due.getAttribute('max');
	expect(max, 'the date field has an upper limit').toMatch(/^\d{4}-\d{2}-\d{2}$/);
	expect(Date.parse(max!) - Date.now()).toBeLessThan(1100 * 864e5);
});

// ---- the menu of suggestions under the line ----

const menu = (page: import('@playwright/test').Page) => page.getByRole('listbox', { name: 'Suggestions' });

test('a slash lists the commands, narrows as you type, and Tab completes', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await line(page).click();
	await line(page).pressSequentially('/');
	await expect(line(page)).toHaveAttribute('aria-expanded', 'true');
	await expect(menu(page).getByRole('option')).toHaveCount(3); // commit, checkout, merge
	await expect(menu(page).getByRole('option').first()).toContainText('Add an item');
	await line(page).pressSequentially('che');
	await expect(menu(page).getByRole('option')).toHaveCount(1);
	await line(page).press('Tab');
	await expect(line(page)).toHaveValue('/checkout ');

	// the project is the next thing it offers; Tab takes it, and Enter (nothing arrowed) runs the line
	await expect(menu(page).getByRole('option', { name: /TEST 101/ })).toBeVisible();
	await line(page).press('Tab');
	await expect(line(page)).toHaveValue('/checkout TEST101 ');
	await line(page).press('Enter');
	await expect(page.locator('.head')).toHaveText('(TEST 101)');
});

test('a tap on a row completes it, and Escape hides the menu until the next key', async ({ signedIn: page }) => {
	await line(page).click();
	await line(page).pressSequentially('/');
	await menu(page).getByRole('option', { name: /checkout/ }).click();
	await expect(line(page)).toHaveValue('/checkout ');
	await expect(line(page)).toBeFocused();

	await line(page).fill('/');
	await expect(menu(page)).toBeVisible();
	await line(page).press('Escape');
	await expect(menu(page)).toBeHidden();
	await line(page).pressSequentially('c');
	await expect(menu(page)).toBeVisible();
});

test('every project it could join is offered after -p, and only the typed project after -c', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Midterm 2" exam 10h dec 20');
	await line(page).press('Enter');
	await line(page).fill('"Essay" 1h @PHIL101');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' }).getByText('add: Essay')).toBeVisible();

	await line(page).fill('git commit -m x -p ');
	await expect(menu(page).getByRole('option')).toHaveCount(3);
	await expect(menu(page).getByRole('option', { name: /Essay/ })).toContainText('PHIL101');
	await line(page).fill('git commit -m x -c TEST101 -p ');
	await expect(menu(page).getByRole('option')).toHaveCount(2);
	await expect(menu(page).getByRole('option', { name: /Essay/ })).toHaveCount(0);

	// an item is completed in quotes and the line then reads it as the parent
	await line(page).pressSequentially('mid');
	await line(page).press('Tab');
	await expect(line(page)).toHaveValue('git commit -m x -c TEST101 -p "Midterm 2" ');
	await expect(page.locator('.staged')).toContainText('in Midterm 2');
});

test('Enter commits the line unless you moved through the menu first', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Lab" 1h tomorrow');
	await expect(menu(page)).toBeVisible();
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' }).getByText('add: Lab')).toBeVisible();

	await line(page).fill('"Lab 2" 1h fri');
	await expect(menu(page).getByRole('option', { name: /friday/ })).toBeVisible();
	await line(page).press('ArrowDown');
	await expect(line(page)).toHaveAttribute('aria-activedescendant', 'sg-0');
	await line(page).press('Enter');
	await expect(line(page)).toHaveValue('"Lab 2" 1h friday ');
	await expect(page.getByRole('complementary', { name: 'git log' }).getByText('add: Lab 2')).toHaveCount(0);
});

test('a title word being typed gets no menu, but a space after something offers what could come next', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await expect(menu(page)).toHaveCount(0); // an empty bar offers nothing, so Tab still leaves it
	await line(page).pressSequentially('Lab');
	await expect(menu(page)).toHaveCount(0);
	await expect(line(page)).toHaveAttribute('aria-expanded', 'false');

	// easy format: after a space, the options not used yet, as words
	await line(page).pressSequentially(' 1h ');
	await expect(menu(page).getByRole('option', { name: /^in / })).toBeVisible();
	await expect(menu(page).getByRole('option', { name: /^-e / })).toHaveCount(0); // the time is already in the line
	await menu(page).getByRole('option', { name: /^@/ }).click();
	await expect(line(page)).toHaveValue('Lab 1h @');
	await expect(menu(page).getByRole('option', { name: /TEST 101/ })).toBeVisible(); // and its values follow

	// git format: the same, as flags, with what is typed left out
	await line(page).fill('git commit -m "x" -c "TEST 101" ');
	await expect(menu(page).getByRole('option', { name: /^-d / })).toBeVisible();
	await expect(menu(page).getByRole('option', { name: /^-c / })).toHaveCount(0);
});

test('the rest of the chosen suggestion shows faintly after the cursor, and → takes it', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Lab" 1h fri');
	await expect(page.locator('.mirror .ghost')).toHaveText('day ');
	await line(page).press('ArrowRight');
	await expect(line(page)).toHaveValue('"Lab" 1h friday ');
	await expect(page.locator('.mirror .ghost')).toHaveCount(0);
});

test('↑ in the bar brings back what was committed, and ↓ returns to the line being written', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	await line(page).fill('"Lab 1" 1h');
	await line(page).press('Enter');
	await line(page).fill('"Lab 2" 1h');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' }).getByText('add: Lab 2')).toBeVisible();
	await expect(line(page)).toHaveValue('');

	await line(page).press('ArrowUp');
	await expect(line(page)).toHaveValue('"Lab 2" 1h');
	await line(page).press('ArrowUp');
	await expect(line(page)).toHaveValue('"Lab 1" 1h');
	await line(page).press('ArrowDown');
	await line(page).press('ArrowDown');
	await expect(line(page)).toHaveValue('');

	// a half-written line comes back after browsing, and Escape drops what was recalled
	await line(page).fill('"Half" 2h');
	await line(page).press('Home');
	await line(page).press('ArrowUp');
	await expect(line(page)).toHaveValue('"Lab 2" 1h');
	await line(page).press('Escape');
	await expect(line(page)).toHaveValue('"Half" 2h');
});

test('the chips under the line select their value in it, and offer an option the line does not have', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up');
	// three days out, so the chip names the weekday: one day out it says "tomorrow"
	const day = new Date(`${dayFromToday(3)}T12:00`).toLocaleDateString('en-US', { weekday: 'short' }).toLowerCase();
	await line(page).fill(`"Lab" 1h ${day}`);
	const staged = page.locator('.staged');
	await line(page).press('Escape'); // the menu for the weekday would sit over the chips
	// the due chip selects the weekday in the line, so typing replaces it
	await staged.getByRole('button', { name: new RegExp(day, 'i') }).click();
	await expect(line(page)).toBeFocused();
	await expect.poll(() => line(page).evaluate((el: HTMLInputElement) => el.value.slice(el.selectionStart!, el.selectionEnd!))).toBe(day);
	// a default (the kind) is not in the line, so its chip offers the option, and Enter takes it
	await staged.getByRole('button', { name: 'Assignment' }).click();
	await expect(line(page)).toHaveValue(`"Lab" 1h ${day} /kind`);
	await line(page).press('Enter');
	await expect(line(page)).toHaveValue(`"Lab" 1h ${day} -k `);
	await expect(menu(page).getByRole('option').first()).toBeVisible();
});

// Two items with one title made the suggestion rows share a key, which crashed the page into "500 Internal Error".
test('two items with the same title can be tabbed through without breaking the page', async ({ signedIn: page }) => {
	const errors: string[] = [];
	page.on('pageerror', (e) => errors.push(String(e)));
	await addFirstItem(page, 'Lab', 'MATH 221');
	await line(page).fill('"Lab" 1h dec 12 @PHIL101');
	await line(page).press('Enter');
	await expect(page.getByRole('complementary', { name: 'git log' })).toContainText(/add: Lab.*add: Lab/s);

	await line(page).focus();
	await page.keyboard.type('/commit -m "X" -a "');
	await expect(page.getByRole('option', { name: /^Lab/ })).toHaveCount(2); // both are offered
	await page.keyboard.press('Tab');
	await expect(line(page)).toHaveValue(/-a "[0-9a-f]{8}" $/); // written as its hash, so it means that one

	// and Tab from the bare slash, over and over, is fine
	await line(page).fill('');
	await line(page).focus();
	await page.keyboard.type('/');
	for (let i = 0; i < 30; i++) await page.keyboard.press('Tab');
	await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
	expect(errors).toEqual([]);
});

test('Esc lets go of the commit bar: the menu first, then the cursor', async ({ signedIn: page }) => {
	await line(page).focus();
	await page.keyboard.type('/');
	await expect(page.getByRole('option').first()).toBeVisible();
	await page.keyboard.press('Escape'); // closes the menu, still in the bar
	await expect(page.getByRole('option')).toHaveCount(0);
	await expect(line(page)).toBeFocused();
	await page.keyboard.press('Escape'); // now it lets go
	await expect(line(page)).not.toBeFocused();
	// and with nothing open, one Esc is enough
	await line(page).focus();
	await page.keyboard.press('Escape');
	await expect(line(page)).not.toBeFocused();
});

test('the format guide is a toggle: it stays open while you type in the bar, and closes from its title or a click outside the card', async ({ signedIn: page }) => {
	const formats = page.locator('details.formats');
	const title = formats.locator('summary');
	await title.click();
	await expect(formats).toHaveAttribute('open', '');
	await line(page).click();
	await page.keyboard.type('Essay -d friday');
	await expect(formats).toHaveAttribute('open', ''); // typing in the bar keeps it open
	await title.click();
	await expect(formats).not.toHaveAttribute('open'); // its title closes it
	await title.click();
	await page.locator('main h1, main').first().click({ position: { x: 5, y: 5 } }); // outside the card
	await expect(formats).not.toHaveAttribute('open');
});

test('a line that would not fit says so, keeps saying so while the title changes, and stops once the estimate fits', async ({ signedIn: page }) => {
	await addFirstItem(page, 'Warm-up'); // the project to commit into
	const lint = page.locator('#lint');
	await line(page).fill('"Thesis" 300h tomorrow');
	await expect(lint).toContainText('Won’t fit');
	await line(page).fill('"Thesis draft" 300h tomorrow');
	await expect(lint).toContainText('Won’t fit');
	await line(page).fill('"Thesis draft" 30m tomorrow');
	await expect(lint).not.toContainText('Won’t fit');
});
