import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { withClient } from '../../scripts/postgres.ts';
import { clearAnimalTables } from '../../scripts/local-database.ts';
import { answerWith, draftOf, TestAssistant } from '../support/intake-assistant.ts';
import { drawPicture } from '../support/made-up-pictures.ts';
import { expect, test, withAssistant } from './application.ts';
import { linkedPerson, newAccount, signIn } from './people.ts';

// Each worker has its own application and database, so these can run at the same time.
test.describe.configure({ mode: 'parallel' });
test.beforeEach(async ({ app }) => {
	await withClient(app.administrator, clearAnimalTables);
	newAccount(app);
});

const coat = { fur: '#8f9aa6', light: '#e9edf0', dark: '#66717d', eyes: '#e0a93c', pattern: 'plain' } as const;
const photo = async () => ({ buffer: await drawPicture({ coat, pose: 'portrait', scene: 'garden' }), name: 'photo.jpg', mimeType: 'image/jpeg' });
const animal = (page: Page, number: number) => page.getByRole('group', { name: `Animal ${number}` });
const save = (page: Page) => page.getByRole('button', { name: 'Save intake' }).click();
const mainLinks = (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('link');

test('a foster adds several animals with photos, and a failed photo is named', async ({ app, page }) => {
	await linkedPerson(app);
	await signIn(page);
	await mainLinks(page).filter({ hasText: 'Intake' }).click();
	await expect(page.getByRole('heading', { name: 'New intake' })).toBeVisible();
	await expect(page.getByText('Added by Test Foster')).toBeVisible();
	// Without an assistant, the form is all there is. A foster has no choice of foster.
	await expect(page.getByRole('heading', { name: 'Describe what you found' })).toHaveCount(0);
	await expect(page.getByLabel(/^Who will foster/)).toHaveCount(0);

	await page.getByLabel('Where').fill('Behind the barn');
	await animal(page, 1).getByLabel('Kind of animal').selectOption('Cat');
	await animal(page, 1).getByLabel('Color or markings').fill('orange');
	await animal(page, 1).getByLabel('Age').fill('about 8 weeks');
	await expect(animal(page, 1).getByText('the name will be “Orange kitten”')).toBeVisible();
	// Enter never saves, because a saved report can't be changed.
	await animal(page, 1).getByLabel('Age').press('Enter');
	await expect(page).toHaveURL(/\/intake$/);

	await page.getByRole('button', { name: 'Add another animal' }).click();
	await expect(animal(page, 2).getByLabel('Name')).toBeFocused();
	await animal(page, 2).getByLabel('Name').fill('Biscuit');
	await page.getByRole('button', { name: 'Add another animal' }).click();
	await page.getByRole('button', { name: 'Remove animal 3' }).click();
	await expect(animal(page, 3)).toHaveCount(0);
	await animal(page, 1).locator('input[type=file]').setInputFiles([await photo()]);
	await animal(page, 2).locator('input[type=file]').setInputFiles([await photo()]);
	// The first photo that is sent fails.
	await page.route('**/photos/add', (route) => route.abort(), { times: 1 });
	await save(page);

	await expect(page.getByRole('heading', { name: 'Intake report' })).toBeVisible();
	await expect(page.getByText('Intake saved')).toBeVisible();
	await expect(page.getByRole('alert').getByRole('link')).toHaveText(['Photo 1 of Orange kitten']);
	await expect(page.locator('.animal-link strong')).toHaveText(['Orange kitten', 'Biscuit']);
	await expect(page.getByText('With Test Foster')).toHaveCount(2);
	await expect(page.getByText('Behind the barn')).toBeVisible();
	await page.locator('.animal-link').filter({ hasText: 'Biscuit' }).click();
	await expect(page.locator('.tile')).toHaveCount(1);
	await page.getByRole('link', { name: /^Intake report,/ }).click();
	await page.getByRole('link', { name: 'Past intakes' }).click();
	await expect(page.locator('a.entry')).toContainText(['Orange kitten, Biscuit']);
});

test('nothing typed is lost when saving fails, and saving again adds one report', async ({ app, page }) => {
	await linkedPerson(app);
	await signIn(page);
	await page.goto('/intake');
	await page.getByLabel('Exact date, if you know it').fill('2099-01-01');
	await animal(page, 1).getByLabel('Notes').fill('Only once');
	await save(page);
	await expect(page.getByText("The date can't be in the future.")).toBeVisible();
	await expect(page.getByLabel('Exact date, if you know it')).toBeFocused();
	await expect(animal(page, 1).getByLabel('Notes')).toHaveValue('Only once');
	await page.getByLabel('Exact date, if you know it').fill('');
	// It arrives, but the answer is lost.
	await page.route('**/intake?/save', async (route) => {
		await route.fetch({ maxRedirects: 0 });
		await route.abort();
	}, { times: 1 });
	await save(page);
	await expect(page.getByRole('alert')).toContainText('Your entries are still here.');
	await save(page);
	await expect(page.getByRole('heading', { name: 'Intake report' })).toBeVisible();
	await page.goto('/intake/past');
	await expect(page.locator('a.entry')).toHaveCount(1);
});

test('an Administrator adds an animal without a foster, assigns it, and moves it', async ({ app, page }) => {
	await linkedPerson(app, 'First Foster');
	newAccount(app);
	await linkedPerson(app, 'Both Roles', ['foster', 'administrator']);
	await signIn(page);
	await page.goto('/intake');
	await expect(page.getByLabel('Who will foster this animal?')).toHaveValue('none');
	await expect(page.getByLabel('Who will foster this animal?').locator('option').nth(1)).toHaveText('Me');
	await animal(page, 1).getByLabel('Name').fill('Pebble');
	await save(page);
	await expect(page.getByText('No foster yet')).toBeVisible();

	await page.goto('/');
	await expect(page.getByRole('main').locator('h2').first()).toHaveText('Needs a foster');
	await page.getByRole('link', { name: 'Assign a foster to Pebble' }).click();
	await page.getByLabel('Foster', { exact: true }).selectOption({ label: 'First Foster' });
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.locator('.about')).toContainText('First Foster');
	const address = new URL(page.url()).pathname;

	// Someone else changes it while this form is open.
	await page.getByRole('link', { name: 'Change foster' }).click();
	const other = await page.context().newPage();
	await other.goto(`${address}/foster`);
	await other.getByLabel('Foster', { exact: true }).selectOption({ label: 'Both Roles' });
	await other.getByRole('button', { name: 'Save' }).click();
	await expect(other.getByRole('link', { name: 'Change foster' })).toBeVisible();
	await page.getByLabel('Foster', { exact: true }).selectOption({ label: 'Both Roles' });
	await page.getByRole('button', { name: 'Save' }).click();
	// The same choice is already saved, so there is nothing to refuse.
	await expect(page.getByRole('link', { name: 'Change foster' })).toBeVisible();
	await page.goto(`${address}/foster`);
	await other.goto(`${address}/foster`);
	await other.getByLabel('Foster', { exact: true }).selectOption({ label: 'First Foster' });
	await other.getByRole('button', { name: 'Save' }).click();
	await expect(other.getByRole('link', { name: 'Change foster' })).toBeVisible();
	await page.getByLabel('Foster', { exact: true }).selectOption({ label: 'Both Roles' });
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('alert')).toContainText('Someone else changed the foster first.');
});

test('only the right people can add an intake or choose a foster, and everyone can read', async ({ app, page, browser }) => {
	const foster = await linkedPerson(app);
	await signIn(page);
	await page.goto('/intake');
	await save(page);
	await expect(page.getByRole('heading', { name: 'Intake report' })).toBeVisible();
	const report = new URL(page.url()).pathname;
	const home = (await page.locator('.animal-link').getAttribute('href')) ?? '';
	const headers = { origin: app.origin };
	// A foster can't change who fosters an animal, even their own.
	expect((await page.context().request.get(`${home}/foster`)).status()).toBe(403);
	expect((await page.context().request.post(`${home}/foster`, { headers, form: { foster, assignment: '' }, maxRedirects: 0 })).status()).toBe(403);

	for (const roles of [[], ['health_director']] as const) {
		newAccount(app);
		await linkedPerson(app, 'Private Visitor', [...roles]);
		const context = await browser.newContext({ baseURL: app.origin });
		const visitor = await context.newPage();
		await signIn(visitor);
		await expect(mainLinks(visitor)).toHaveText(['Animals']);
		await visitor.goto(report);
		await expect(visitor.getByRole('heading', { name: 'Intake report' })).toBeVisible();
		await visitor.goto('/intake/past');
		await expect(visitor.locator('a.entry')).toHaveCount(1);
		await expect(visitor.getByRole('link', { name: 'New intake' })).toHaveCount(0);
		expect((await visitor.goto('/intake'))?.status()).toBe(403);
		await expect(visitor.getByRole('heading', { name: 'Only fosters and Administrators can add animals.' })).toBeVisible();
		for (const path of ['/intake?/save', '/intake?/animals', `${home}/foster`]) {
			expect((await context.request.post(path, { headers, form: { animal: '1' }, maxRedirects: 0 })).status(), path).toBe(403);
		}
		await context.close();
	}
	// There is no assistant here, so there is nothing to ask for a draft.
	expect((await page.context().request.post('/intake/draft', { headers, data: { description: 'x', animals: [] } })).status()).toBe(404);
});

test('works without scripts', async ({ app, browser }) => {
	await linkedPerson(app, 'Plain Administrator', ['administrator']);
	const context = await browser.newContext({ baseURL: app.origin, javaScriptEnabled: false });
	const page = await context.newPage();
	await signIn(page);
	await page.goto('/intake');
	await page.getByLabel('Where').fill('Barn');
	await animal(page, 1).getByLabel('Color or markings').fill('Gray');
	// Enter keeps the page open with everything that was typed.
	await animal(page, 1).getByLabel('Color or markings').press('Enter');
	await expect(animal(page, 1).getByLabel('Color or markings')).toHaveValue('Gray');
	await page.getByRole('button', { name: 'Add another animal' }).click();
	await animal(page, 2).getByLabel('Name').fill('Second');
	await page.getByRole('button', { name: 'Add another animal' }).click();
	await page.getByRole('button', { name: 'Remove animal 1' }).click();
	await expect(animal(page, 1).getByLabel('Name')).toHaveValue('Second');
	await expect(page.getByLabel('Where')).toHaveValue('Barn');
	await save(page);
	await expect(page.locator('.animal-link strong')).toHaveText(['Second', 'Animal']);
	await expect(page.getByText('No foster yet')).toHaveCount(2);
	await context.close();
});

test('a description fills in the form and never replaces the person’s own words', async ({ app, page }) => {
	test.setTimeout(60_000);
	await linkedPerson(app);
	await signIn(page);
	const assistant = new TestAssistant();
	await withAssistant(app, assistant, async (origin) => {
		await page.goto(`${origin}/intake`);
		const description = page.getByLabel('Description', { exact: true });
		const send = page.getByRole('button', { name: 'Fill in the form' });
		const shaded = page.getByText('Shaded answers came from your description.');
		await expect(shaded).toHaveCount(0);

		// The person types while the answer is on its way.
		let release = () => {};
		const held = new Promise<void>((done) => (release = done));
		const first = draftOf({ species: 'kitten', markings: 'orange', age: 'about 8 weeks' }, { where: 'Near the road', when: 'this morning' });
		assistant.answer = async (body, response) => {
			await held;
			await answerWith(first)(body, response);
		};
		await description.fill('An orange kitten near the road this morning, about 8 weeks old.');
		await send.click();
		await expect(page.getByText('Reading your description…')).toBeVisible();
		await page.getByLabel('Where').fill('My own words');
		release();
		await expect(page.getByText('I filled in one animal. Did you notice anything about its condition, such as an injury?')).toBeVisible();
		await expect(page.getByLabel('Where')).toHaveValue('My own words');
		await expect(page.getByLabel('When', { exact: true })).toHaveValue('this morning');
		await expect(shaded).toBeVisible();
		const markings = animal(page, 1).getByLabel('Color or markings');
		await expect(markings).toHaveClass(/filled/);
		await expect(markings).toHaveAccessibleDescription(/Shaded answers came from your description/);
		await markings.fill('Cream');
		await expect(markings).not.toHaveClass(/filled/);

		// A second message goes with the first, and a failure keeps it.
		assistant.answer = answerWith('broken', 500);
		const message = page.getByLabel('Message', { exact: true });
		await message.fill('It is thin.');
		await send.click();
		await expect(page.getByText("I couldn't fill in the form this time.")).toBeVisible();
		await expect(message).toHaveValue('It is thin.');
		assistant.answer = answerWith(draftOf({ number: 1, markings: 'orange', condition: 'Thin' }));
		await send.click();
		await expect(animal(page, 1).getByLabel('Condition')).toHaveValue('Thin');
		await expect(markings).toHaveValue('Cream');
		const { body, headers } = assistant.requests.at(-1)!;
		expect(body.description).toContain('near the road');
		expect(body.description).toContain('It is thin.');
		expect(headers['x-intake-assistant-secret']).toBe(assistant.secret);
		expect(await page.content()).not.toContain(assistant.secret);
		expect(await page.content()).not.toContain(assistant.address);

		// Text that was typed but not sent is saved too.
		await message.fill('Never sent.');
		const sent = assistant.requests.length;
		await save(page);
		await expect(page.getByRole('heading', { name: 'Intake report' })).toBeVisible();
		await expect(page.getByText('Never sent.')).toBeVisible();
		await expect(page.locator('.animal-link strong')).toHaveText(['Cream kitten']);
		expect(assistant.requests).toHaveLength(sent);
	});
});

for (const scheme of ['light', 'dark'] as const) {
	test(`intake pages are accessible and fit in ${scheme} mode`, async ({ app, page }) => {
		test.setTimeout(120_000);
		await page.emulateMedia({ colorScheme: scheme });
		const check = async (name: string) => {
			const { violations } = await new AxeBuilder({ page })
				.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
				.analyze();
			expect(violations.map((violation) => `${name}: ${violation.id} ${violation.nodes[0]?.html}`)).toEqual([]);
			await page.screenshot({ path: `test-results/pages/${test.info().project.name}-${scheme}-intake-${name}.png`, fullPage: true });
			const size = page.viewportSize();
			await page.setViewportSize({ width: 320, height: 640 });
			const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
			expect(overflow, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
			if (size) await page.setViewportSize(size);
		};
		await linkedPerson(app, 'Sunny Example', ['foster', 'administrator']);
		await signIn(page);
		await page.goto('/intake');
		await check('form');
		const assistant = new TestAssistant();
		await withAssistant(app, assistant, async (origin) => {
			assistant.answer = answerWith(draftOf({ species: 'kitten', markings: 'orange', condition: 'Thin' }, { where: 'Near the road' }));
			await page.goto(`${origin}/intake`);
			await check('with-description');
			await page.getByLabel('Description', { exact: true }).fill('An orange kitten near the road. It is thin.');
			await page.getByRole('button', { name: 'Fill in the form' }).click();
			await expect(page.getByText(/^Reply: I filled in one animal/)).toBeVisible();
			await page.getByRole('button', { name: 'Add another animal' }).click();
			await check('filled-in');
		});
		await page.goto('/intake');
		await animal(page, 1).getByLabel('Name').fill('Pebble');
		await page.getByLabel('Where').fill('Near the road');
		await save(page);
		await expect(page.getByRole('heading', { name: 'Intake report' })).toBeVisible();
		await page.goto(`${page.url()}&photo=${(await page.locator('.animal-link').getAttribute('href'))?.split('/')[2]}.2`);
		await expect(page.getByRole('link', { name: 'Photo 2 of Pebble' })).toBeVisible();
		await check('report');
		await page.goto('/intake/past');
		await check('past');
		await page.goto('/');
		await expect(page.getByRole('heading', { name: 'Needs a foster' })).toBeVisible();
		await check('home');
		await page.getByRole('link', { name: 'Assign a foster to Pebble' }).click();
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await check('assign');
		await page.getByRole('link', { name: 'Cancel' }).click();
		await expect(page.getByRole('link', { name: 'Assign a foster' })).toBeVisible();
		await check('animal');
	});
}
