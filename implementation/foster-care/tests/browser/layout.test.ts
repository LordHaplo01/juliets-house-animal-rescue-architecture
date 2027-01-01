import { join, resolve } from 'node:path';
import type { Locator, Page } from '@playwright/test';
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

test('a large screen shows issues, weight, and every main metric without scrolling', async ({ app, page }) => {
	test.skip(test.info().project.name === 'phone', 'Only for large screens');
	test.setTimeout(120_000);
	const animal = await addFilledAnimal(app, await linkedPerson(app));
	await signIn(page);

	// A full screen without the browser's own bars, the same with everything at 125%, and a very wide one
	for (const size of [{ width: 1920, height: 900 }, { width: 1536, height: 730 }, { width: 3440, height: 1300 }]) {
		const name = `${size.width}x${size.height}`;
		await page.setViewportSize(size);
		await page.goto(`/animals/${animal}`);
		await expect(page.locator('.issue')).toHaveCount(4);
		await expect(page.locator('.health > .metrics > li')).toHaveCount(6);
		await expect(page.locator('.plot circle')).toHaveCount(21);
		const needed = ['.issue', '.latest-weight', '.chart', '.health > .metrics > li', '.page-actions .button'];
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
		const portrait = await box(page.locator('.portrait'));
		expect(portrait.width).toBeGreaterThan(200);
		expect(portrait.width).toBeLessThan(300);

		const [main, history, photos] = [await box(page.locator('.measurements')), await box(page.locator('.history-column')), await box(page.locator('.photos-column'))];
		expect(history.x).toBeGreaterThanOrEqual(main.x + main.width);
		if (size.width >= 2240) {
			// A fourth column, across the whole screen
			expect(photos.x).toBeGreaterThanOrEqual(history.x + history.width);
			expect(photos.x + photos.width).toBeGreaterThan(size.width * 0.95);
			expect(Math.abs(photos.y - main.y)).toBeLessThan(2);
		} else {
			expect(Math.abs(photos.x - main.x)).toBeLessThan(2);
			expect(photos.y).toBeGreaterThanOrEqual(main.y + main.height - 1);
			expect(history.x + history.width).toBeGreaterThan(size.width * 0.95);
		}
		const note = await box(page.locator('.history .note-text').first());
		expect(note.width, 'a readable line').toBeLessThanOrEqual(720);
	}
});

test('a tall screen is filled, and nothing overflows', async ({ app, page }) => {
	test.skip(test.info().project.name === 'phone', 'Only for large screens');
	test.setTimeout(120_000);
	const animal = await addFilledAnimal(app, await linkedPerson(app));
	await signIn(page);
	await page.setViewportSize({ width: 1440, height: 2400 });
	await page.goto(`/animals/${animal}`);
	await expect(page.locator('.plot circle')).toHaveCount(21);
	await picture(page, '1440x2400');
	expect(await overflow(page)).toBeLessThanOrEqual(0);
	// Every metric is shown, the chart is taller, and the photos start on the first screen.
	await expect(page.locator('.tall-only .metrics > li')).toHaveCount(6);
	await expect(page.locator('.tall-only')).toBeVisible();
	await expect(page.locator('.health > .more')).toBeHidden();
	expect((await box(page.locator('.plot'))).height).toBeGreaterThan(250);
	await expect(page.locator('.tiles li').first()).toBeInViewport({ ratio: 1 });
	// The columns reach across the screen, and the main one reaches well down it.
	const [main, history, photos] = [await box(page.locator('.measurements')), await box(page.locator('.history-column')), await box(page.locator('.photos-column'))];
	expect(main.width).toBeGreaterThan(1440 * 0.45);
	expect(history.x + history.width).toBeGreaterThan(1440 * 0.95);
	expect(photos.y + photos.height).toBeGreaterThan(2400 * 0.5);
	// No words are cut off or run out of their card.
	const cut = await page.evaluate(() =>
		[...document.querySelectorAll('.metric, .issue, .latest-weight, .entry')].filter((item) => item.scrollWidth > item.clientWidth + 1).map((item) => item.textContent)
	);
	expect(cut).toEqual([]);
});

test('Home compares every animal on a large screen, and phones keep their layout', async ({ app, page }) => {
	const animal = await addFilledAnimal(app, await linkedPerson(app));
	await signIn(page);
	if (test.info().project.name === 'phone') {
		await expect(page.locator('.lead')).toContainText('4 open issues');
		await expect(page.locator('.animal-table').first()).toBeHidden();
		await page.goto(`/animals/${animal}`);
		await expect(page.locator('.page-top')).toBeHidden();
		await expect(page.locator('.reach .button').first()).toBeInViewport();
		const order = ['.portrait', '.identity', '.health-issues', '.latest-weight', '.chart', '.history', '.photos'];
		const tops = [];
		for (const place of order) tops.push((await box(page.locator(place))).y);
		expect(tops).toEqual(tops.toSorted((one, other) => one - other));
		return;
	}
	for (const width of [1024, 1280, 1440, 1920, 3440]) {
		await page.setViewportSize({ width, height: 900 });
		await page.goto('/');
		await expect(page.locator('.lead')).toBeHidden();
		const row = page.locator('.animal-table tbody tr').first();
		await expect(row).toContainText('Juniper');
		await expect(row).toContainText('2 lb 12 oz');
		await expect(row).toContainText('+0.5 oz over 1 day');
		await expect(row).toContainText('and 2 more');
		expect((await box(row)).height).toBeLessThan(140);
		expect(await overflow(page), `Home, ${width} wide`).toBeLessThanOrEqual(0);
		await page.goto(`/animals/${animal}`);
		expect(await overflow(page), `Animal Page, ${width} wide`).toBeLessThanOrEqual(0);
	}
});
