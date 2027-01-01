import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import sharp from 'sharp';
import { withClient } from '../../scripts/postgres.ts';
import { clearAnimalTables } from '../../scripts/local-database.ts';
import { drawPicture } from '../support/made-up-pictures.ts';
import { expect, test } from './application.ts';
import { linkedPerson, newAccount, signIn } from './people.ts';

const pictures = resolve(import.meta.dirname, '../../.local/screenshots');

test.beforeEach(async ({ app }) => {
	await withClient(app.administrator, clearAnimalTables);
	newAccount(app);
	await linkedPerson(app);
});

/** A tall photo with a colored mark at each corner of a "head", close to the top right corner. */
const marks = { red: [230, 20, 20], green: [20, 200, 20], blue: [20, 20, 230], yellow: [240, 230, 20] } as const;
const head = { left: 760, top: 40, size: 380, mark: 70 };
function markedPhoto() {
	const far = head.size - head.mark;
	const at = [[0, 0], [far, 0], [0, far], [far, far]];
	return sharp({ create: { width: 1200, height: 1600, channels: 3, background: '#808080' } })
		.composite(
			Object.values(marks).map(([r, g, b], index) => ({
				input: { create: { width: head.mark, height: head.mark, channels: 3 as const, background: { r, g, b } } },
				left: head.left + (at[index]?.[0] ?? 0),
				top: head.top + (at[index]?.[1] ?? 0)
			}))
		)
		.jpeg({ quality: 95, chromaSubsampling: '4:4:4' })
		.toBuffer();
}

/** Where the middle of each mark appears, as parts of the picture. Missing marks are left out. */
async function findMarks(place: Locator) {
	const { data, info } = await sharp(await place.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	const found: Record<string, [number, number]> = {};
	for (const [name, color] of Object.entries(marks)) {
		let [count, x, y] = [0, 0, 0];
		for (let at = 0; at < data.length; at += 3) {
			if (color.some((part, index) => Math.abs(part - (data[at + index] ?? 0)) > 28)) continue;
			count++;
			x += (at / 3) % info.width;
			y += Math.floor(at / 3 / info.width);
		}
		if (count > 4) found[name] = [x / count / info.width, y / count / info.height];
	}
	return found;
}
const wholeHead = (place: Locator, message: string) =>
	expect.poll(async () => Object.keys(await findMarks(place)).sort(), { message }).toEqual(['blue', 'green', 'red', 'yellow']);

const choose = async (page: Page, buffer: Buffer) => page.locator('input[type=file]').last().setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Adjust photo' });
const stage = (page: Page) => dialog(page).locator('.stage');
const zoom = (page: Page) => dialog(page).getByLabel('Zoom');
const press = async (page: Page, name: string, times = 1) => {
	for (let count = 0; count < times; count++) await dialog(page).getByRole('button', { name, exact: true }).press('Enter');
};
const lead = (page: Page) => page.locator('.card-photo .photo:visible');

test('the chosen area is shown everywhere, whole, and can be adjusted again', async ({ app, page }) => {
	test.setTimeout(90_000);
	const problems: string[] = [];
	page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
	page.on('pageerror', (error) => problems.push(error.message));
	await signIn(page);

	// While adding an animal, with buttons only
	await page.goto('/animals/new');
	await page.getByLabel('Name', { exact: true }).fill('Marked');
	await choose(page, await markedPhoto());
	await wholeHead(page.getByRole('img', { name: 'The one you chose' }), 'chosen photo');
	await page.getByRole('button', { name: 'Adjust photo' }).click();
	await wholeHead(stage(page), 'before adjusting');
	const { violations } = await new AxeBuilder({ page }).include('dialog').analyze();
	expect(violations.map((violation) => violation.id)).toEqual([]);
	await zoom(page).fill('2.5');
	await press(page, 'Move left', 12);
	await press(page, 'Move down', 16);
	await wholeHead(stage(page), 'after moving');
	const framed = await findMarks(stage(page));
	await page.screenshot({ path: join(pictures, `adjust-marks-${test.info().project.name}.png`) });
	await press(page, 'Use this');
	await expect(dialog(page)).toHaveCount(0);
	await page.getByRole('button', { name: 'Add animal' }).click();
	await expect(page.getByRole('heading', { name: 'Marked' })).toBeVisible();
	await wholeHead(page.locator('.portrait .photo'), 'Animal Page');
	await wholeHead(page.locator('.tiles .photo'), 'photo history');
	// A square place shows exactly what the square in "Adjust photo" showed.
	const tile = await findMarks(page.locator('.tiles .photo'));
	for (const name of Object.keys(marks)) {
		expect(Math.abs((tile[name]?.[0] ?? 9) - (framed[name]?.[0] ?? 0)), name).toBeLessThan(0.03);
		expect(Math.abs((tile[name]?.[1] ?? 9) - (framed[name]?.[1] ?? 0)), name).toBeLessThan(0.03);
	}
	const address = new URL(page.url()).pathname;
	for (const size of [{ width: 390, height: 844 }, { width: 1000, height: 800 }, { width: 900, height: 420 }]) {
		await page.setViewportSize(size);
		await page.goto('/');
		await wholeHead(lead(page), `Home, ${size.width} wide`);
	}
	await page.setViewportSize(test.info().project.use.viewport ?? { width: 1280, height: 800 });

	// Saved photos can be turned later. Opening one shows all of it, turned.
	const files = () => {
		const folder = app.environment.PHOTO_DIRECTORY ?? '';
		return ['originals', 'display'].flatMap((name) =>
			readdirSync(join(folder, name)).map((file) => createHash('sha256').update(readFileSync(join(folder, name, file))).digest('hex'))
		);
	};
	const before = files();
	await page.goto(address);
	await page.locator('.tile a').click();
	const photo = page.locator('.viewer .photo');
	await wholeHead(photo, 'whole photo');
	await page.getByRole('button', { name: 'Adjust photo' }).click();
	const reopened = await findMarks(stage(page));
	expect(Math.abs((reopened.red?.[0] ?? 9) - (framed.red?.[0] ?? 0))).toBeLessThan(0.03);
	await press(page, 'Rotate right');
	await wholeHead(stage(page), 'turned');
	await press(page, 'Use this');
	await expect(dialog(page)).toHaveCount(0);
	const box = await photo.boundingBox();
	expect((box?.width ?? 0) / (box?.height ?? 1)).toBeCloseTo(4 / 3, 1);
	await wholeHead(photo, 'whole photo, turned');
	// The head was at the top right, so it is now at the bottom right.
	const turned = await findMarks(photo);
	expect([(turned.red?.[0] ?? 0) > 0.8, (turned.red?.[1] ?? 0) > 0.5]).toEqual([true, true]);
	await page.goto(address);
	await wholeHead(page.locator('.tiles .photo'), 'photo history, turned');

	// Nothing is lost if saving fails, and "Reset" goes back to the start.
	await page.locator('.tile a').click();
	await page.getByRole('button', { name: 'Adjust photo' }).click();
	await press(page, 'Reset');
	await expect(zoom(page)).toHaveValue('1');
	expect(problems).toEqual([]);
	await page.route('**/photos/*?/adjust', (route) => route.abort(), { times: 1 });
	await press(page, 'Use this');
	await expect(dialog(page).getByRole('alert')).toContainText('Not saved.');
	await press(page, 'Use this');
	await expect(dialog(page)).toHaveCount(0);
	expect((await photo.boundingBox())?.height).toBeGreaterThan((await photo.boundingBox())?.width ?? 9999);
	expect(files()).toEqual(before);
});

test('a chosen photo is moved and zoomed by dragging, the wheel, and two fingers', async ({ page }) => {
	await signIn(page);
	await page.goto('/animals/new');
	await page.getByLabel('Name', { exact: true }).fill('Dragged');
	await page.getByRole('button', { name: 'Add animal' }).click();
	await page.getByRole('link', { name: 'Add photo' }).click();
	const coat = { fur: '#e8a05c', light: '#fdf0dd', dark: '#c4763a', eyes: '#8fbf5a', pattern: 'tabby' } as const;
	await choose(page, await drawPicture({ coat, pose: 'portrait', scene: 'window', tall: true }));
	await page.getByRole('button', { name: 'Adjust photo 1' }).click();
	const box = await stage(page).boundingBox();
	if (!box) throw new Error('No square');
	const width = page.viewportSize()?.width ?? 0;
	expect(Math.abs(box.x + box.width / 2 - width / 2), 'in the middle').toBeLessThan(10);
	await expect(dialog(page).getByRole('button', { name: 'Use this' })).toBeInViewport({ ratio: 1 });
	const at = (x: number, y: number) => [box.x + box.width * x, box.y + box.height * y] as const;
	await page.mouse.move(...at(0.5, 0.5));
	await page.mouse.wheel(0, -200);
	await expect.poll(async () => Number(await zoom(page).inputValue())).toBeGreaterThan(1.2);
	const transform = () => stage(page).locator('g').getAttribute('transform');
	const before = await transform();
	await page.mouse.down();
	await page.mouse.move(...at(0.5, 0.7), { steps: 4 });
	await page.mouse.up();
	expect(await transform()).not.toBe(before);

	if (test.info().project.name === 'phone') {
		const zoomed = Number(await zoom(page).inputValue());
		const touch = await page.context().newCDPSession(page);
		const fingers = (apart: number) => [0.5 - apart, 0.5 + apart].map((x, id) => ({ x: at(x, 0)[0], y: at(0, 0.5)[1], id }));
		await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(0.1) });
		for (const apart of [0.13, 0.16, 0.2]) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(apart) });
		await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		await expect.poll(async () => Number(await zoom(page).inputValue())).toBeGreaterThan(zoomed * 1.6);
	}
	await page.screenshot({ path: join(pictures, `adjust-photo-${test.info().project.name}.png`) });
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
	await press(page, 'Use this');
	await page.getByRole('button', { name: 'Save 1 photo' }).click();
	await expect(page.locator('.portrait image')).toBeVisible();
	await page.goto('/');
	// The photo fills its side of the card, and never covers the words.
	const [card, photo, words] = [
		await page.locator('.animal-card').boundingBox(), await lead(page).boundingBox(), await page.locator('.card-words').boundingBox()
	];
	if (!card || !photo || !words) throw new Error('No card');
	if (test.info().project.name === 'phone') {
		expect(Math.abs(photo.width - card.width)).toBeLessThan(3);
		expect(photo.y + photo.height).toBeLessThanOrEqual(words.y + 1);
	} else {
		expect(Math.abs(photo.height - card.height)).toBeLessThan(3);
		expect(photo.x + photo.width).toBeLessThanOrEqual(words.x + 1);
	}
	await page.waitForLoadState('networkidle');
	await page.screenshot({ path: join(pictures, `adjust-home-${test.info().project.name}.png`) });
});
