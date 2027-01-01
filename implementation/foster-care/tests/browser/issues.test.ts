import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { addFilledAnimal } from '../support/filled-animal.ts';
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
const coat = { fur: '#8f9aa6', light: '#e9edf0', dark: '#66717d', eyes: '#e0a93c', pattern: 'plain' } as const;

test('follows an issue from the first photo until it is resolved, and reopens it', async ({ app, page }) => {
	await linkedPerson(app);
	await signIn(page);
	const address = await addAnimal(page, 'Pebble');
	await page.goto(`${address}/updates/add`);
	await page.getByLabel('Note').fill('Scratched at breakfast');
	await save(page);
	await expect(page.locator('.saved-lines')).toContainText('Scratched at breakfast');

	await page.goto(address);
	await page.getByRole('link', { name: 'Add issue' }).click();
	await save(page);
	await expect(page.getByText('Add a title, such as “Nose injury”.')).toBeVisible();
	await page.getByLabel('Title').fill('Nose injury');
	await expect(page.getByLabel('Date seen')).toBeHidden();
	await page.getByLabel('Seen by a vet').selectOption('Yes');
	await page.getByLabel('Date seen').fill('2026-03-02');
	const buffer = await drawPicture({ coat, pose: 'portrait', scene: 'garden' });
	await page.locator('input[type=file][multiple]').setInputFiles({ buffer, name: 'photo.jpg', mimeType: 'image/jpeg' });
	await page.getByLabel('Caption').fill('Day one');
	await save(page);
	await expect(page.getByRole('heading', { name: 'Nose injury' })).toBeVisible();
	await expect(page.getByText('Day one')).toBeVisible();
	await expect(page.getByText('Yes, March 2, 2026')).toBeVisible();
	await expect(page.locator('.details dd').last()).toHaveText('Not recorded');

	// A saved update is linked, and a check-in starts with the issue chosen.
	await page.getByRole('link', { name: 'Link saved updates' }).click();
	await page.getByRole('checkbox', { name: /Scratched at breakfast/ }).check();
	await save(page);
	await expect(page.locator('.history')).toContainText('Scratched at breakfast');
	await page.getByRole('link', { name: 'Add check-in' }).click();
	await expect(page.getByRole('checkbox', { name: 'Nose injury' })).toBeChecked();
	await page.getByLabel('Note').fill('Scab is smaller');
	await save(page);
	await page.getByRole('link', { name: 'Nose injury' }).click();
	await expect(page.locator('.history')).toContainText('Scab is smaller');

	await page.getByRole('button', { name: 'Watching' }).click();
	await expect(page.getByText(/Changed from Open to Watching by/)).toBeVisible();
	await page.goto(address);
	await expect(page.locator('.issue')).toContainText('Watching · Checked today');
	await page.goto('/');
	await expect(page.locator(test.info().project.name === 'phone' ? '.lead' : '.animal-table').first()).toContainText(
		test.info().project.name === 'phone' ? '1 open issue' : 'Nose injury'
	);
	await page.goto(address);
	await page.locator('.issue').click();
	await page.getByRole('button', { name: 'Resolved' }).click();
	await expect(page.getByText(/Changed from Watching to Resolved by/)).toBeVisible();
	await page.goto(address);
	await expect(page.locator('.issue')).toHaveCount(0);
	await page.getByRole('link', { name: 'Past issues (1)' }).click();
	await page.locator('.issue').click();
	await page.getByRole('button', { name: 'Open', exact: true }).click();
	await expect(page.getByText(/Changed from Resolved to Open by/)).toBeVisible();

	await page.getByRole('link', { name: 'Edit issue' }).click();
	await page.getByLabel('Title').fill('Nose scratch');
	await save(page);
	await expect(page.getByRole('heading', { name: 'Nose scratch' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Earlier versions' })).toBeVisible();
	await page.getByRole('button', { name: 'Remove this issue' }).click();
	await expect(page.getByText('This issue is removed.')).toBeVisible();
	await page.getByRole('button', { name: 'Restore issue' }).click();
	await expect(page.getByRole('link', { name: 'Add check-in' })).toBeVisible();
});

test('issues work without scripts', async ({ app, browser }) => {
	await linkedPerson(app);
	const context = await browser.newContext({ baseURL: app.origin, javaScriptEnabled: false });
	const page = await context.newPage();
	await signIn(page);
	const address = await addAnimal(page, 'Plain');
	await page.goto(`${address}/issues/add`);
	await page.getByLabel('Title').fill('Cough');
	const buffer = await drawPicture({ coat, pose: 'sleeping', scene: 'garden' });
	await page.locator('input[type=file]').setInputFiles({ buffer, name: 'photo.jpg', mimeType: 'image/jpeg' });
	await save(page);
	await expect(page.getByRole('heading', { name: 'Cough' })).toBeVisible();
	await expect(page.locator('.tiles li')).toHaveCount(1);
	await page.getByRole('button', { name: 'Resolved' }).click();
	await expect(page.getByText(/Changed from Open to Resolved by/)).toBeVisible();
	await context.close();
});

test('the chart names the weight under the pointer, and lists them all', async ({ app, page }) => {
	const animal = await addFilledAnimal(app, await linkedPerson(app));
	await signIn(page);
	await page.goto(`/animals/${animal}`);
	const plot = page.locator('.plot');
	await expect(plot).toHaveAttribute('aria-label', /^21 weights from .*last 2 lb 12 oz/);
	await expect(page.locator('.chart-notes')).toContainText('Last 30 days');
	await expect(async () => {
		await plot.hover({ position: { x: 4, y: 40 } });
		await expect(page.locator('.chart-notes strong')).toHaveText('2 lb 2 oz', { timeout: 1000 });
	}).toPass();
	await page.getByText('Weights as a list').click();
	await expect(page.locator('.chart-notes tbody tr')).toHaveCount(21);
});

for (const scheme of ['light', 'dark'] as const) {
	test(`issue pages and the filled Animal Page are accessible and fit in ${scheme} mode`, async ({ app, page }) => {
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
		const animal = `/animals/${await addFilledAnimal(app, await linkedPerson(app))}`;
		await signIn(page);
		await check('home');
		await page.goto(animal);
		await expect(page.locator('.issue')).toHaveCount(4);
		// At the end of the page, the phone's floating buttons sit below the content and cover nothing.
		await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
		await check('animal');
		await page.goto(animal);
		await page.locator('.issue').filter({ hasText: 'Nose injury' }).click();
		await expect(page.getByRole('heading', { name: 'Nose injury' })).toBeVisible();
		await check('issue');
		const issue = new URL(page.url()).pathname;
		for (const path of [`${issue}/edit`, `${issue}/link`, `${animal}/issues`, `${animal}/issues/add`]) {
			await page.goto(path);
			await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
			await check(path.replace(animal, ''));
		}
	});
}
