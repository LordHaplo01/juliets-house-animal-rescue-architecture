import { join, resolve } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { addAnimal } from '../../src/lib/server/foster-care/animals.ts';
import { addUpdate } from '../../src/lib/server/foster-care/updates.ts';
import { loadSettings } from '../../src/lib/server/platform/settings.ts';
import { addFilledAnimal } from '../support/filled-animal.ts';
import { expect, test } from './application.ts';
import { linkedPerson, newAccount, signIn } from './people.ts';

const pictures = resolve(import.meta.dirname, '../../.local/screenshots');

test.describe.configure({ mode: 'parallel' });
test.beforeEach(({ app }) => newAccount(app));

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const box = async (place: Locator) => {
	const found = await place.boundingBox();
	if (!found) throw new Error('Not shown');
	return found;
};
const picture = (page: Page, name: string) => page.screenshot({ path: join(pictures, `layout-${name}.png`) });
const columns = async (page: Page) =>
	[await box(page.locator('.profile')), await box(page.locator('.measurements')), await box(page.locator('.side-column'))] as const;

// The newest results are from today, or all of them are from an earlier day and shown with their date.
for (const earlier of [false, true]) {
	test(`a large screen shows issues, results, and weight without scrolling, recorded ${earlier ? 'earlier' : 'today'}`, async ({ app, page }) => {
		test.skip(test.info().project.name === 'phone', 'Only for large screens');
		test.setTimeout(120_000);
		const animal = await addFilledAnimal(app, await linkedPerson(app), earlier ? 1 : 0);
		await signIn(page);

		// A full screen without the browser's own bars, the same with everything at 125%, and a very wide one
		for (const size of [{ width: 1920, height: 900 }, { width: 1536, height: 730 }, { width: 3440, height: 1300 }]) {
			const name = `${size.width}x${size.height}${earlier ? '-earlier' : ''}`;
			await page.setViewportSize(size);
			await page.goto(`/animals/${animal}`);
			await page.evaluate(() => document.fonts.ready);
			await expect(page.locator('.issue')).toHaveCount(4);
			await expect(page.locator('.result')).toHaveCount(earlier ? 0 : 12);
			await expect(page.locator('.remaining a')).toHaveCount(earlier ? 12 : 0);
			if (earlier) await expect(page.locator('.remaining')).toContainText('Stool: Soft, yesterday');
			await expect(page.locator('.plot circle')).toHaveCount(21);
			const needed = ['.issue', earlier ? '.remaining a' : '.result', '.weight-now', '.page-actions .button'];
			// The one exception: on the smallest screen, the chart may be lower.
			if (size.height > 800) needed.push('.chart');
			const bottoms = await page.evaluate(
				(places) => places.map((place) => [place, Math.max(...[...document.querySelectorAll(place)].map((item) => item.getBoundingClientRect().bottom))] as const),
				needed
			);
			await picture(page, name);
			for (const [place, bottom] of bottoms) expect(bottom, `${place} at ${name}`).toBeLessThanOrEqual(size.height);
			expect(await page.evaluate(() => scrollY)).toBe(0);
			expect(await overflow(page), name).toBeLessThanOrEqual(0);
			// Nothing floats over the content.
			await expect(page.locator('.reach')).toBeHidden();
			const small = await page.evaluate(() =>
				[...document.querySelectorAll('.animal-page *')]
					.filter((item) => [...item.childNodes].some((node) => node.nodeType === 3 && node.textContent?.trim()) && parseFloat(getComputedStyle(item).fontSize) < 16)
					.map((item) => item.textContent)
			);
			expect(small, `text under 16 pixels at ${name}`).toEqual([]);

			// Three columns, in the middle, and never more than 1800 pixels together
			const [who, main, side] = await columns(page);
			expect(main.x).toBeGreaterThanOrEqual(who.x + who.width);
			expect(side.x).toBeGreaterThanOrEqual(main.x + main.width);
			expect(Math.abs(side.y - main.y)).toBeLessThan(2);
			expect(side.x + side.width - who.x).toBeLessThanOrEqual(1800);
			expect(Math.abs(who.x - (size.width - side.x - side.width))).toBeLessThan(20);
			const portrait = await box(page.locator('.portrait'));
			expect(portrait.width).toBeGreaterThan(200);
			expect(portrait.width).toBeLessThanOrEqual(300);
		}
	});
}

test('a tall screen has a taller chart, and nothing overflows', async ({ app, page }) => {
	test.skip(test.info().project.name === 'phone', 'Only for large screens');
	test.setTimeout(120_000);
	const animal = await addFilledAnimal(app, await linkedPerson(app));
	await signIn(page);
	await page.setViewportSize({ width: 1440, height: 2400 });
	await page.goto(`/animals/${animal}`);
	await expect(page.locator('.plot circle')).toHaveCount(21);
	await picture(page, '1440x2400');
	expect(await overflow(page)).toBeLessThanOrEqual(0);
	expect((await box(page.locator('.plot'))).height).toBeGreaterThan(250);
	const [, main, side] = await columns(page);
	expect(main.width).toBeGreaterThan(1440 * 0.45);
	expect(side.x + side.width).toBeGreaterThan(1440 * 0.95);
	// No words are cut off or run out of their card.
	const cut = await page.evaluate(() =>
		[...document.querySelectorAll('.result, .issue, .latest-weight, .entry')].filter((item) => item.scrollWidth > item.clientWidth + 1).map((item) => item.textContent)
	);
	expect(cut).toEqual([]);
});

test('open issues come first, and green is only for ordinary choices', async ({ app, page }) => {
	const animal = await addFilledAnimal(app, await linkedPerson(app));
	await signIn(page);
	await page.goto(`/animals/${animal}`);
	await expect(page.locator('.measurements h2')).toHaveText(['Open health issues', 'Today', 'Weight', 'Photos']);
	// The words always show, and everything else uses the plain surface.
	await expect(page.locator('.result.ordinary')).toHaveText([
		/Eating\s*Ate well/, /Urine\s*Usual amount/, /Energy\s*Playful/, /Skin and coat\s*Looks healthy/, /Ears\s*Clean/, /Mouth and gums\s*Pink/,
		/Belly\s*Soft/, /Vomiting\s*None/
	]);
	await expect(page.locator('.result:not(.ordinary)')).toHaveText([/Stool\s*Soft/, /Eyes and nose\s*Watery, Sneezing/, /Temperature\s*101.5 °F/, /Medication\s*Eye drops/]);
	const color = (place: string) => page.locator(place).first().evaluate((item) => getComputedStyle(item).backgroundColor);
	expect(await color('.result.ordinary')).not.toBe(await color('.result:not(.ordinary)'));
});

test('an animal with no weights has one line in place of the chart, and every metric opens the form', async ({ app, page }) => {
	const id = await linkedPerson(app);
	const { settings } = loadSettings(app.environment.SETTINGS_FILE ?? '');
	const person = { id, name: '', roles: ['foster' as const] };
	const resources = { database: app.pool, settings };
	const animal = await addAnimal(resources, person, { name: 'Pebble', requestKey: crypto.randomUUID() });
	await addUpdate(resources, person, animal, { stool: ['soft'], requestKey: [crypto.randomUUID()] }, { now: new Date(Date.now() - 86_400_000) });
	await signIn(page);
	await page.goto(`/animals/${animal}`);
	await expect(page.locator('.measurements h2')).toHaveText(['Today', 'Weight', 'Health issues', 'Photos']);
	await expect(page.locator('.weight-area')).toContainText('None yet. The chart starts with the third weight.');
	await expect(page.locator('.chart, .chart-notes')).toHaveCount(0);
	await expect(page.locator('.remaining a')).toHaveCount(12);
	await expect(page.locator('.measurements')).not.toContainText('More');
	expect(await overflow(page)).toBeLessThanOrEqual(0);
	await picture(page, `no-weights-${test.info().project.name}`);
	await page.getByRole('link', { name: 'Stool: Soft, yesterday' }).click();
	await expect(page).toHaveURL(/\?metric=stool#stool$/);
	await page.goto(`/animals/${animal}`);
	await page.getByRole('link', { name: 'Belly', exact: true }).click();
	await expect(page.getByRole('group', { name: 'Belly' })).toBeVisible();
});

test('the history list is filtered, with and without scripts', async ({ app, page, browser }) => {
	const animal = await addFilledAnimal(app, await linkedPerson(app));
	await signIn(page);
	await page.goto(`/animals/${animal}`);
	await expect(page.locator('.filter button')).toHaveCount(0);
	await page.getByLabel('Show in history').selectOption('Medication');
	await expect(page).toHaveURL(/show=medication/);
	await expect(page.locator('.history .entry')).toHaveCount(1);
	await expect(page.getByLabel('Show in history')).toHaveValue('medication');

	const context = await browser.newContext({ baseURL: app.origin, javaScriptEnabled: false });
	const plain = await context.newPage();
	await signIn(plain);
	await plain.goto(`/animals/${animal}`);
	await plain.getByLabel('Show in history').selectOption('Medication');
	await plain.getByRole('button', { name: 'Show' }).click();
	await expect(plain.locator('.history .entry')).toHaveCount(1);
	await expect(plain.getByLabel('Show in history')).toHaveValue('medication');
	await context.close();
});

test('Home has a card for each animal, and phones keep their layout', async ({ app, page }) => {
	const animal = await addFilledAnimal(app, await linkedPerson(app));
	await signIn(page);
	const card = page.locator('.animal-card').first();
	for (const text of ['Juniper', 'Nose injury, open', '2 lb 12 oz', '+0.5 oz over 1 day']) await expect(card).toContainText(text);
	if (test.info().project.name === 'phone') {
		await expect(page.locator('.recent')).toBeHidden();
		const words = await box(card.locator('.card-words'));
		const photo = await box(card.locator('.photo:visible'));
		expect(words.y).toBeGreaterThanOrEqual(photo.y + photo.height - 1);
		await page.goto(`/animals/${animal}`);
		await expect(page.locator('.reach .button').first()).toBeInViewport();
		const order = ['.portrait', '.identity', '.health-issues', '.today', '.latest-weight', '.chart', '.photos', '.history'];
		const tops = [];
		for (const place of order) tops.push((await box(page.locator(place))).y);
		expect(tops).toEqual(tops.toSorted((one, other) => one - other));
		return;
	}
	for (const width of [700, 1024, 1180, 1181, 1280, 1440, 1920, 3440]) {
		await page.setViewportSize({ width, height: 900 });
		await page.goto('/');
		await expect(page.locator('.recent')).toBeVisible({ visible: width > 1180 });
		if (width > 1180) await expect(page.locator('.recent li')).toHaveCount(8);
		expect((await box(card.locator('.photo:visible'))).width).toBeCloseTo(200, 0);
		expect(await overflow(page), `Home, ${width} wide`).toBeLessThanOrEqual(0);
		await page.goto(`/animals/${animal}`);
		expect(await overflow(page), `Animal Page, ${width} wide`).toBeLessThanOrEqual(0);
	}
});
