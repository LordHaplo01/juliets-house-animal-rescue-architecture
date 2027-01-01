import type { Page } from '@playwright/test';
import sharp from 'sharp';
import { drawPicture } from '../support/made-up-pictures.ts';
import { expect, test } from './application.ts';
import { linkedPerson, newAccount, signIn } from './people.ts';
import { findHidden, heic, phonePhoto } from '../support/photos.ts';

// Each worker has its own application and database, so these can run at the same time.
test.describe.configure({ mode: 'parallel' });
test.beforeEach(({ app }) => newAccount(app));

const coat = { fur: '#8f9aa6', light: '#e9edf0', dark: '#66717d', eyes: '#e0a93c', pattern: 'plain' } as const;
const drawing = (pose: 'portrait' | 'sleeping' = 'portrait') => drawPicture({ coat, pose, scene: 'garden' });
const file = (buffer: Buffer, name = 'photo.jpg', mimeType = 'image/jpeg') => ({ buffer, name, mimeType });

/** Adds an animal through the page and returns its address. */
async function addAnimal(page: Page, name: string): Promise<string> {
	await page.goto('/animals/new');
	await page.getByLabel('Name', { exact: true }).fill(name);
	await page.getByRole('button', { name: 'Add animal' }).click();
	await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
	return new URL(page.url()).pathname;
}

const choosePhotos = (page: Page, ...files: ReturnType<typeof file>[]) => page.locator('input[type=file][multiple]').setInputFiles(files);
const portrait = (page: Page) => page.locator('.portrait .photo');
/** The address of the photo on the Animal Page */
const portraitFile = (page: Page) => page.locator('.portrait image:not(.backdrop)').getAttribute('href');
/** Waits until the photo is prepared and its file has arrived. */
const drawn = async (page: Page, selector: string) => {
	const address = await page.locator(`${selector} image:not(.backdrop)`).first().getAttribute('href');
	expect((await page.context().request.get(address ?? '')).headers()['content-type']).toBe('image/webp');
};

test('adds an animal with only a name, then fills in the rest', async ({ app, page }) => {
	await linkedPerson(app);
	await signIn(page);
	await page.getByRole('link', { name: 'Add animal' }).click();
	await page.getByLabel('Name', { exact: true }).fill('Gray kitten');
	await page.getByRole('button', { name: 'Add animal' }).click();
	await expect(page.getByRole('heading', { name: 'Gray kitten' })).toBeVisible();
	// Health values are "Not recorded", and nothing is shown for what comes in a later piece.
	await expect(page.getByRole('main').getByRole('heading')).toHaveText(['Gray kitten', 'Health issues', 'Health']);
	await expect(page.locator('.latest-weight')).toContainText('Not recorded');
	await expect(page.locator('.details, .summary, .personal-line, .photos, .history')).toHaveCount(0);
	await expect(page.getByRole('main').locator('[disabled]')).toHaveCount(0);
	await expect(page.getByText(/schedule|ask for help/i)).toHaveCount(0);

	await page.getByRole('link', { name: 'Edit Gray kitten' }).click();
	await page.getByLabel('Name', { exact: true }).fill('Pebble');
	await page.getByLabel('In a few words').fill('Purrs at <b>soup</b>');
	await page.getByLabel('Kind of animal').selectOption('Cat');
	await page.getByLabel('Sex').selectOption('Female');
	await expect(page.getByLabel('Age today')).toBeHidden();
	await page.getByRole('radio', { name: 'About this old' }).check();
	await page.getByLabel('Age today').fill('9');
	const litter = `Soup litter ${test.info().project.name}`;
	await page.getByLabel('Litter', { exact: true }).selectOption('New litter…');
	await page.getByLabel('Name of the new litter').fill(litter);
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { name: 'Pebble', exact: true })).toBeVisible();
	await expect(page.getByText('Cat, about 9 weeks (estimated)')).toBeVisible();
	await expect(page.getByText('Purrs at <b>soup</b>')).toBeVisible();

	await page.goto('/animals/new');
	await page.getByLabel('Name', { exact: true }).fill('Noodle');
	await page.getByLabel('Litter', { exact: true }).selectOption({ label: `${litter} (Pebble)` });
	await page.locator('input[type=file]').setInputFiles(file(await drawing()));
	await expect(page.getByRole('img', { name: 'The one you chose' })).toBeVisible();
	await page.getByRole('button', { name: 'Add animal' }).click();
	await expect(page.getByRole('heading', { name: 'Noodle' })).toBeVisible();
	await drawn(page, '.portrait');
	await page.getByRole('link', { name: 'Pebble' }).click();
	await expect(page.getByRole('heading', { name: 'Pebble', exact: true })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Noodle' })).toBeVisible();
	await page.getByRole('link', { name: 'Home', exact: true }).click();
	const phone = test.info().project.name === 'phone';
	const newest = page.locator(phone ? '.lead' : '.animal-table tbody tr').first();
	await expect(newest).toContainText('Noodle');
	await expect(newest).toContainText('New photo today');
	await expect(phone ? page.locator('.animals').first() : page.locator('.animal-table tbody tr').nth(1)).toContainText('Pebble');
});

test('adds several photos, then pins, unpins, removes, and restores one', async ({ app, page }) => {
	await linkedPerson(app);
	await signIn(page);
	const address = await addAnimal(page, 'Pebble');
	const add = page.getByRole('link', { name: 'Add photo' });
	await expect(add).toBeInViewport();
	await add.click();
	await choosePhotos(page, file(await phonePhoto('jpeg')), file(await drawing()), file(await drawing('sleeping')));
	// The date inside the first photo is suggested and can be changed.
	await expect(page.getByLabel('Taken').first()).toHaveValue('2026-03-04T05:06');
	await page.getByLabel('Caption').nth(1).fill('First day home');
	await page.getByRole('button', { name: "Don't add photo 3" }).click();
	await page.getByRole('button', { name: 'Save 2 photos' }).click();
	await expect(page).toHaveURL(address);
	await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Wednesday, March 4' })).toBeVisible();
	await drawn(page, '.portrait');
	await expect(portrait(page)).toHaveAttribute('aria-label', 'First day home');
	await expect(page.locator('.tiles .photo')).toHaveCount(2);

	// On a phone it is always within reach, even at the end of a long page.
	if (test.info().project.name === 'phone') {
		await page.mouse.wheel(0, 5000);
		await expect(add).toBeInViewport();
	}

	await page.locator('.tiles a').nth(1).click();
	await page.getByRole('button', { name: 'Pin as display photo' }).click();
	await expect(page.getByText("This is Pebble's display photo.")).toBeVisible();
	await page.goto(address);
	await expect(portrait(page)).toHaveAttribute('aria-label', 'Pebble, Wednesday, March 4');
	await expect(page.getByText('Pinned')).toBeVisible();
	await page.locator('.tiles a').nth(1).click();
	await page.getByRole('button', { name: 'Unpin' }).click();
	await expect(page.getByRole('button', { name: 'Pin as display photo' })).toBeVisible();
	await page.getByRole('button', { name: 'Remove photo' }).click();
	await expect(page.getByText('This photo is removed.')).toBeVisible();
	await page.goto(address);
	await expect(page.locator('.tiles .photo')).toHaveCount(1);
	await page.getByRole('link', { name: 'Removed photos (1)' }).click();
	await page.locator('.tiles a').click();
	await page.getByRole('button', { name: 'Restore photo' }).click();
	await expect(page.getByRole('button', { name: 'Remove photo' })).toBeVisible();
	await page.goto(address);
	await expect(page.locator('.tiles .photo')).toHaveCount(2);
	await expect(page.getByRole('link', { name: /Removed photos/ })).toHaveCount(0);
});

test('a photo with a location never shows or sends it', async ({ app, page }) => {
	await linkedPerson(app);
	await signIn(page);
	const original = await phonePhoto('jpeg');
	expect(findHidden(original).length).toBeGreaterThan(2);

	// Everything the application sends to the browser from here on is checked.
	const received: Promise<{ address: string; type: string; body: Buffer }>[] = [];
	page.on('response', (response) => {
		// The browser's own preview of a photo that was just chosen
		if (response.url().startsWith('blob:')) return;
		const empty = Buffer.alloc(0);
		received.push(
			response.body().catch(() => empty).then((body) => ({ address: response.url(), type: response.headers()['content-type'] ?? '', body }))
		);
	});
	const address = await addAnimal(page, 'Traveler');
	await page.goto(`${address}/photos/add`);
	await choosePhotos(page, file(original, 'secret-street.jpg'));
	await page.getByRole('button', { name: 'Save 1 photo' }).click();
	await drawn(page, '.portrait');
	const photo = (await portraitFile(page))?.split('/')[2] ?? '';
	for (const next of ['/', address, `${address}/photos/${photo}`, `${address}/edit`]) await page.goto(next, { waitUntil: 'load' });
	for (const size of ['small', 'medium', 'large']) {
		const response = await page.context().request.get(`/photos/${photo}/${size}`);
		expect(response.headers()).toMatchObject({ 'content-type': 'image/webp', 'cache-control': 'private, no-cache', 'x-content-type-options': 'nosniff' });
		received.push(response.body().then((body) => ({ address: size, type: 'image/webp', body })));
	}

	const all = await Promise.all(received);
	const photos = all.filter((item) => item.type === 'image/webp' && item.body.length > 0);
	expect(photos.length).toBeGreaterThan(5);
	expect(all.filter((item) => item.type.startsWith('image/') && !/webp|svg/.test(item.type))).toEqual([]);
	for (const item of all) {
		expect(findHidden(item.body), item.address).toEqual([]);
		expect(item.body.includes('secret-street'), item.address).toBe(false);
		// The original is never sent back, whole or as part of something else.
		expect(item.body.includes(original.subarray(-200)), item.address).toBe(false);
	}
	for (const item of photos) {
		const { exif, xmp, icc, iptc } = await sharp(item.body).metadata();
		expect([exif, xmp, icc, iptc], item.address).toEqual([undefined, undefined, undefined, undefined]);
	}
	expect(findHidden(Buffer.from(app.log()))).toEqual([]);
	expect(app.log()).not.toMatch(/secret-street|Traveler/);
	for (const other of ['original', 'originals', '..%2foriginals', 'large.jpg']) {
		expect((await page.context().request.get(`/photos/${photo}/${other}`)).status(), other).toBe(404);
	}
});

test('explains photos that can’t be used or shown, and keeps the good ones', async ({ app, page }) => {
	await linkedPerson(app);
	await signIn(page);
	const address = await addAnimal(page, 'Pebble');
	await page.goto(`${address}/photos/add`);
	const large = Buffer.concat([await drawing(), Buffer.alloc(25 * 1024 ** 2)]);
	await choosePhotos(page, file(Buffer.from('not a photo')), file(large), file(heic, 'IMG.HEIC', 'image/heic'), file(await drawing()));
	await expect(page.getByText('This photo is larger than 25 MB.')).toBeVisible();
	await page.getByRole('button', { name: 'Save 3 photos' }).click();
	await expect(page.getByText("This isn't a photo Foster Care can use")).toBeVisible();
	await expect(page.getByText('Saved', { exact: true })).toHaveCount(2);
	await page.goto(address);
	await drawn(page, '.portrait');
	await page.getByRole('link', { name: "Saved, but it can't be shown yet" }).click();
	await expect(page.getByText('open Settings, Camera, Formats, and choose Most Compatible.')).toBeVisible();
	await expect(page.getByRole('button', { name: /Pin/ })).toHaveCount(0);

	// The server refuses a request that is too large, whatever the page allows.
	const response = await page.context().request.post(`${address}/photos/add`, {
		headers: { origin: app.origin },
		multipart: { photo: file(Buffer.alloc(27 * 1024 ** 2)) }
	});
	expect(response.status()).toBe(413);
});

test('nothing entered is lost when the connection drops or the session ends', async ({ app, page }) => {
	await linkedPerson(app);
	await signIn(page);
	const address = await addAnimal(page, 'Pebble');
	await page.goto(`${address}/photos/add`);
	await choosePhotos(page, file(await drawing()));
	await page.getByLabel('Caption').fill('Kept');
	// The photo arrives, but the answer is lost. Sending it again must not add another.
	await page.route('**/photos/add', async (route) => {
		await route.fetch();
		await route.abort();
	}, { times: 1 });
	await page.getByRole('button', { name: 'Save 1 photo' }).click();
	await expect(page.getByRole('alert')).toContainText('Not saved. Your entries are still here.');
	await expect(page.getByLabel('Caption')).toHaveValue('Kept');
	await page.getByRole('button', { name: 'Save 1 photo' }).click();
	await expect(page).toHaveURL(address);
	await expect(page.locator('.tiles li')).toHaveCount(1);

	await page.getByRole('link', { name: 'Edit Pebble' }).click();
	await page.getByLabel('Color or markings').fill('Gray and white');
	await page.route('**/edit', (route) => route.abort(), { times: 1 });
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('alert')).toContainText('Your entries are still here.');
	await page.context().clearCookies();
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('alert')).toContainText("you're signed out");
	const [tab] = await Promise.all([page.waitForEvent('popup'), page.getByRole('link', { name: 'Sign in in a new tab' }).click()]);
	await tab.getByRole('link', { name: 'Sign in' }).click();
	await expect(tab.getByRole('heading', { name: /^Hello/ })).toBeVisible();
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByText('Gray and white')).toBeVisible();
});

test('a change by someone else is not overwritten', async ({ app, page }) => {
	await linkedPerson(app);
	await signIn(page);
	const address = await addAnimal(page, 'Pebble');
	await page.goto(`${address}/edit`);
	const other = await page.context().newPage();
	await other.goto(`${address}/edit`);
	await other.getByLabel('Color or markings').fill('Tabby');
	await other.getByRole('button', { name: 'Save' }).click();
	await expect(other.getByText('Tabby')).toBeVisible();
	await page.getByLabel('In a few words').fill('Mine');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('alert')).toContainText('Someone else changed this. Copy anything you need, then reload.');
	await expect(page.getByLabel('In a few words')).toHaveValue('Mine');
	await page.goto(address);
	await expect(page.getByText('Tabby')).toBeVisible();
	await expect(page.getByText('Mine')).toHaveCount(0);
});

test('another person can look but not change, and signing out ends access to photos', async ({ app, page, browser }) => {
	await linkedPerson(app);
	await signIn(page);
	const address = await addAnimal(page, 'Pebble');
	await page.goto(`${address}/photos/add`);
	await choosePhotos(page, file(await drawing()));
	await page.getByRole('button', { name: 'Save 1 photo' }).click();
	await drawn(page, '.portrait');
	const photo = (await portraitFile(page)) ?? '';

	newAccount(app);
	await linkedPerson(app, 'Private Visitor');
	const context = await browser.newContext({ baseURL: app.origin });
	const visitor = await context.newPage();
	await signIn(visitor);
	await expect(visitor.getByRole('heading', { name: 'Foster animals' })).toBeVisible();
	await visitor.goto(address);
	await drawn(visitor, '.portrait');
	await expect(visitor.getByText('Test Foster')).toBeVisible();
	await expect(visitor.getByRole('link', { name: /Edit|Add photo/ })).toHaveCount(0);
	for (const path of [`${address}/edit`, `${address}/photos/add`]) {
		expect((await visitor.goto(path))?.status()).toBe(403);
		await expect(visitor.getByRole('heading', { name: 'Only their foster, the Health Director, or an Administrator can change this.' })).toBeVisible();
		const response = await context.request.post(path, { headers: { origin: app.origin }, multipart: { name: 'Taken over' }, maxRedirects: 0 });
		expect(response.status(), path).toBe(403);
	}
	const id = photo.split('/')[2];
	expect((await context.request.post(`${address}/photos/${id}?/remove`, { headers: { origin: app.origin }, form: {}, maxRedirects: 0 })).status()).toBe(403);
	expect(app.log()).toContain('not_allowed');

	// The browser may keep a copy, but it must ask first.
	const first = await context.request.get(photo);
	const etag = first.headers().etag ?? '';
	expect((await context.request.get(photo, { headers: { 'if-none-match': etag } })).status()).toBe(304);
	await visitor.goto('/');
	await visitor.getByRole('button', { name: 'Sign out' }).click();
	await expect(visitor.getByText("You're signed out of Foster Care.")).toBeVisible();
	for (const headers of [{}, { 'if-none-match': etag }] as Record<string, string>[]) {
		const response = await context.request.get(photo, { headers, maxRedirects: 0 });
		expect([response.status(), (await response.body()).length < 500]).toEqual([303, true]);
	}
	await context.close();
	expect((await page.context().request.get('/animals/00000000-0000-4000-8000-000000000000')).status()).toBe(404);
	expect((await page.context().request.get('/animals/not-an-animal')).status()).toBe(404);
});

test('works without scripts and with a keyboard', async ({ app, browser, page }) => {
	await linkedPerson(app);
	const context = await browser.newContext({ baseURL: app.origin, javaScriptEnabled: false });
	const plain = await context.newPage();
	await signIn(plain);
	await plain.goto('/animals/new');
	await plain.getByLabel('Name', { exact: true }).fill('Plain');
	await plain.locator('input[type=file]').setInputFiles(file(await drawing()));
	await plain.getByRole('button', { name: 'Add animal' }).click();
	await expect(plain.getByRole('heading', { name: 'Plain' })).toBeVisible();
	await plain.getByRole('link', { name: 'Add photo' }).click();
	await plain.getByLabel('Photo', { exact: true }).setInputFiles(file(await drawing('sleeping')));
	await plain.getByLabel('Caption (optional)').fill('No scripts');
	await plain.getByRole('button', { name: 'Save photo' }).click();
	await expect(plain.getByText('No scripts')).toBeVisible();
	await expect(plain.locator('.tiles li')).toHaveCount(2);
	await context.close();

	await signIn(page);
	await page.locator(test.info().project.name === 'phone' ? '.lead-link' : '.row-link').first().focus();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('heading', { name: 'Plain' })).toBeVisible();
	await page.getByRole('link', { name: 'Add photo' }).focus();
	await page.keyboard.press('Enter');
	await page.locator('input[type=file][multiple]').focus();
	const chooser = page.waitForEvent('filechooser');
	await page.keyboard.press('Space');
	await (await chooser).setFiles(file(await drawing()));
	const caption = page.getByLabel('Caption');
	await caption.focus();
	await page.keyboard.type('By keyboard');
	await page.getByRole('button', { name: 'Save 1 photo' }).focus();
	await page.keyboard.press('Enter');
	await expect(page.getByText('By keyboard')).toBeVisible();
});
