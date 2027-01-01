import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { drawPicture } from '../support/made-up-pictures.ts';
import { expect, test } from './application.ts';
import { linkedPerson, newAccount, signIn } from './people.ts';

test.describe.configure({ mode: 'parallel' });
test.beforeEach(({ app }) => newAccount(app));

async function addAnimal(page: Page, name: string): Promise<string> {
	await page.goto('/animals/new');
	await page.getByLabel('Name', { exact: true }).fill(name);
	await page.getByRole('button', { name: 'Add animal' }).click();
	await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
	return new URL(page.url()).pathname;
}

const save = (page: Page) => page.getByRole('button', { name: 'Save', exact: true }).click();
const savedLines = (page: Page) => page.locator('.saved-lines');

test('saves an update, shows it in large text, and corrects it', async ({ app, page }) => {
	await linkedPerson(app);
	await signIn(page);
	const address = await addAnimal(page, 'Pebble');
	await expect(page.locator('.latest-weight')).toContainText('Not recorded');
	await page.getByRole('link', { name: 'Log', exact: true }).click();

	// The animal stays in sight, and number fields ask for a number keypad.
	const which = page.locator('.which');
	await expect(which).toContainText('Pebble');
	await expect(page.locator('input[name=pounds]')).toHaveAttribute('inputmode', 'decimal');
	await expect(page.locator('input[name=grams]')).toBeHidden();
	await page.getByRole('radio', { name: 'Now' }).scrollIntoViewIfNeeded();
	await expect(which).toBeInViewport({ ratio: 0.9 });

	await page.locator('input[name=pounds]').fill('2');
	await page.locator('input[name=ounces]').fill('3');
	const stool = page.getByRole('group', { name: 'Stool' });
	await stool.getByRole('checkbox', { name: 'None seen' }).check();
	await stool.getByRole('checkbox', { name: 'Soft' }).check();
	await stool.getByRole('checkbox', { name: 'Loose' }).check();
	await expect(stool.getByRole('checkbox', { name: 'None seen' })).not.toBeChecked();
	await expect(stool.getByRole('checkbox', { checked: true })).toHaveCount(2);
	const energy = page.getByRole('group', { name: 'Energy' });
	await energy.getByRole('checkbox', { name: 'Quiet' }).check();
	await energy.getByRole('checkbox', { name: 'Normal' }).check();
	await expect(energy.getByRole('checkbox', { checked: true })).toHaveCount(1);
	await save(page);
	await expect(savedLines(page)).toContainText('2 lb 3 oz');
	await expect(savedLines(page)).toContainText('Soft, Loose');

	// The Edit button is right there.
	await page.getByRole('link', { name: 'Edit', exact: true }).click();
	await expect(page.locator('input[name=ounces]')).toHaveValue('3');
	await page.locator('input[name=ounces]').fill('3.5');
	await page.getByLabel('Note').fill('Ate <b>everything</b>');
	await save(page);
	await expect(savedLines(page)).toContainText('2 lb 3.5 oz');
	await expect(page.getByRole('heading', { name: 'Earlier versions' })).toBeVisible();
	await page.getByRole('link', { name: 'Done' }).click();
	await expect(page).toHaveURL(address);
	await expect(page.locator('.latest-weight')).toContainText('2 lb 3.5 oz');
	await expect(page.getByText('Ate <b>everything</b>')).toBeVisible();
	await expect(page.getByRole('link', { name: 'Edited' })).toBeVisible();

	// One tap in the history opens it for editing.
	await page.locator('.history a.entry').click();
	await expect(page.getByLabel('Date and time')).toBeVisible();
	await page.getByRole('button', { name: 'Remove this update' }).click();
	await expect(page.getByText('This update is removed.')).toBeVisible();
	await page.getByRole('button', { name: 'Restore update' }).click();
	await expect(page.getByRole('link', { name: 'Edit', exact: true })).toBeVisible();
	await page.goto('/');
	await expect(page.locator(test.info().project.name === 'phone' ? '.lead' : '.animal-table').first()).toContainText('Weighed today');
});

test('asks "Is this right?" and can still save', async ({ app, page }) => {
	await linkedPerson(app);
	await signIn(page);
	const address = await addAnimal(page, 'Pebble');
	const log = async (pounds: string) => {
		await page.goto(`${address}/updates/add`);
		await page.locator('input[name=pounds]').fill(pounds);
		await page.getByLabel('Note').fill('Kept');
		await save(page);
	};
	await log('2');
	await expect(savedLines(page)).toContainText('2 lb');
	await log('22');
	await expect(page.getByRole('heading', { name: 'Is this right?' })).toBeVisible();
	await expect(page.locator('.question')).toContainText('The last one was 2 lb, today (+320 oz).');
	await expect(page.getByLabel('Note')).toHaveValue('Kept');
	await page.getByRole('button', { name: 'Save it anyway' }).click();
	await expect(savedLines(page)).toContainText('22 lb');
});

test('adds photos to an update, and moves all of it to the right animal', async ({ app, page }) => {
	await linkedPerson(app);
	await signIn(page);
	const right = await addAnimal(page, 'Noodle');
	const wrong = await addAnimal(page, 'Pebble');
	await page.goto(`${wrong}/updates/add`);
	await page.locator('input[name=ounces]').fill('14.5');
	const coat = { fur: '#8f9aa6', light: '#e9edf0', dark: '#66717d', eyes: '#e0a93c', pattern: 'plain' } as const;
	const buffer = await drawPicture({ coat, pose: 'portrait', scene: 'garden' });
	await page.locator('input[type=file][multiple]').setInputFiles({ buffer, name: 'photo.jpg', mimeType: 'image/jpeg' });
	await page.getByLabel('Caption').fill('On the scale');
	await save(page);
	await expect(savedLines(page)).toContainText('14.5 oz');
	await expect(page.getByText('On the scale')).toBeVisible();

	await page.getByRole('link', { name: 'Edit', exact: true }).click();
	await page.getByRole('link', { name: 'Wrong animal?' }).click();
	await page.getByRole('link', { name: /Noodle/ }).click();
	await expect(page.getByRole('heading', { name: 'Move this to Noodle?' })).toBeVisible();
	await expect(page.locator('.move')).toContainText('Pebble');
	await page.getByRole('button', { name: 'Move to Noodle' }).click();
	await expect(page.locator('.which')).toContainText('Noodle');
	await expect(page.getByText('On the scale')).toBeVisible();
	await page.goto(wrong);
	await expect(page.locator('.history')).toContainText('Moved to Noodle');
	await expect(page.locator('.latest-weight')).toContainText('Not recorded');
	await page.goto(right);
	await expect(page.locator('.history')).toContainText('Moved from Pebble');
	await expect(page.locator('.latest-weight')).toContainText('14.5 oz');
});

test('nothing entered is lost without a connection, and saving again adds one update', async ({ app, page }) => {
	await linkedPerson(app);
	await signIn(page);
	const address = await addAnimal(page, 'Pebble');
	await page.goto(`${address}/updates/add`);
	// Photos can be added once the page's scripts are running.
	await expect(page.locator('input[type=file][multiple]')).toBeAttached();
	await page.getByLabel('Note').fill('Only once');
	// It arrives, but the answer is lost.
	await page.route('**/updates/add', async (route) => {
		await route.fetch({ maxRedirects: 0 });
		await route.abort();
	}, { times: 1 });
	await save(page);
	await expect(page.getByRole('alert')).toContainText('Not saved. Your entries are still here.');
	await expect(page.getByLabel('Note')).toHaveValue('Only once');
	await save(page);
	await expect(savedLines(page)).toContainText('Only once');
	await page.goto(address);
	await expect(page.locator('.history .entries li')).toHaveCount(1);
});

test('updates work without scripts', async ({ app, browser }) => {
	await linkedPerson(app);
	const context = await browser.newContext({ baseURL: app.origin, javaScriptEnabled: false });
	const page = await context.newPage();
	await signIn(page);
	const address = await addAnimal(page, 'Plain');
	const log = async (grams: string) => {
		await page.goto(`${address}/updates/add`);
		await page.getByRole('radio', { name: 'grams' }).check();
		await page.locator('input[name=grams]').fill(grams);
		await save(page);
	};
	await log('992');
	await expect(savedLines(page)).toContainText('2 lb 3 oz');
	await log('9920');
	await expect(page.getByRole('heading', { name: 'Is this right?' })).toBeVisible();
	await page.getByRole('button', { name: 'Save it anyway' }).click();
	await expect(savedLines(page)).toContainText('21 lb 13.9 oz');
	await context.close();
});

for (const scheme of ['light', 'dark'] as const) {
	test(`update pages are accessible and fit in ${scheme} mode`, async ({ app, page }) => {
		test.setTimeout(120_000);
		await page.emulateMedia({ colorScheme: scheme });
		const check = async (name: string) => {
			const { violations } = await new AxeBuilder({ page })
				.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
				.analyze();
			expect(violations.map((violation) => `${name}: ${violation.id} ${violation.nodes[0]?.html}`)).toEqual([]);
			const size = page.viewportSize();
			await page.setViewportSize({ width: 320, height: 640 });
			const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
			expect(overflow, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
			if (size) await page.setViewportSize(size);
		};
		await linkedPerson(app);
		await signIn(page);
		await addAnimal(page, 'Noodle');
		const address = await addAnimal(page, 'Pebble');
		await page.goto(`${address}/updates/add?metric=belly#belly`);
		await expect(page.getByRole('group', { name: 'Belly' })).toBeVisible();
		await check('add-update');
		await page.locator('input[name=pounds]').fill('200');
		await page.getByRole('group', { name: 'Belly' }).getByRole('checkbox', { name: 'Round' }).check();
		await page.getByLabel('Medication').fill('Drops');
		await save(page);
		await expect(page.getByRole('heading', { name: 'Is this right?' })).toBeVisible();
		await check('question');
		await page.getByRole('button', { name: 'Save it anyway' }).click();
		await expect(savedLines(page)).toContainText('200 lb');
		await check('saved');
		await page.getByRole('link', { name: 'Edit', exact: true }).click();
		await expect(page.getByLabel('Date and time')).toBeVisible();
		await check('edit-update');
		await page.getByRole('link', { name: 'Wrong animal?' }).click();
		await expect(page.getByRole('heading', { name: 'Which animal is this for?' })).toBeVisible();
		await check('move');
		await page.goto(address);
		await expect(page.getByRole('heading', { name: 'History' })).toBeVisible();
		// At the end of the page, the floating buttons sit below the content and cover nothing.
		await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
		await check('animal-with-history');
	});
}
