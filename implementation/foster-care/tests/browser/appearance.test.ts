import { randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { addMadeUpAnimals, madeUpAnimals } from '../support/made-up-animals.ts';
import { drawPicture } from '../support/made-up-pictures.ts';
import { addAnimal } from '../../src/lib/server/foster-care/animals.ts';
import { addPhoto } from '../../src/lib/server/foster-care/photos.ts';
import { readDatabaseConfiguration } from '../../src/lib/server/platform/configuration.ts';
import { DocumentStore } from '../../src/lib/server/platform/documents.ts';
import { PhotoPreparation } from '../../src/lib/server/platform/photo-preparation.ts';
import { loadSettings } from '../../src/lib/server/platform/settings.ts';
import { clearAnimalTables } from '../../scripts/local-database.ts';
import { withClient } from '../../scripts/postgres.ts';
import { expect, test, type TestApplication } from './application.ts';
import { linkedPerson, newAccount, signIn } from './people.ts';

/** Git ignores this folder. The pictures are for people to look at. */
const pictures = resolve(import.meta.dirname, '../../.local/screenshots');

// Each worker has its own application and database, so these can run at the same time.
test.describe.configure({ mode: 'parallel' });

/** Gives a new foster the made-up cats and signs in. */
async function withCats(app: TestApplication, page: Page) {
	await withClient(app.administrator, clearAnimalTables);
	newAccount(app);
	const id = await linkedPerson(app, 'Sunny Example');
	const { SETTINGS_FILE = '', PHOTO_DIRECTORY = '' } = app.environment;
	await addMadeUpAnimals(readDatabaseConfiguration(app.environment), PHOTO_DIRECTORY, loadSettings(SETTINGS_FILE).settings, id);
	await signIn(page);
	return id;
}

for (const scheme of ['light', 'dark'] as const) {
	test(`animal pages are accessible and fit in ${scheme} mode`, async ({ app, page }) => {
		test.setTimeout(120_000);
		const problems: string[] = [];
		page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
		page.on('pageerror', (error) => problems.push(error.message));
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
			await picture(name);
		};
		const picture = async (name: string) => {
			// Photos lower on the page load when they come into view.
			await page.evaluate(async () => {
				for (const image of document.images) image.loading = 'eager';
				await Promise.all([...document.images].map((image) => image.decode().catch(() => {})));
				scrollTo(0, 0);
			});
			const file = join(pictures, `${name}-${test.info().project.name}-${scheme}`);
			await page.screenshot({ path: `${file}.png` });
			await page.screenshot({ path: `${file}-whole-page.png`, fullPage: true });
		};

		const id = await withCats(app, page);
		await check('home');
		await page.getByRole('link', { name: 'Add animal' }).click();
		await expect(page.getByRole('heading', { name: "Who's joining you?" })).toBeVisible();
		await check('add-animal');
		await page.getByRole('radio', { name: 'About this old' }).check();
		await page.getByLabel('Litter', { exact: true }).selectOption('New litter…');
		await page.getByRole('button', { name: 'Add animal' }).click();
		await expect(page.getByText('Add a name.')).toBeVisible();
		await check('add-animal-needs-fixing');
		await page.goto('/');
		await page.getByRole('link', { name: /^Biscuit/ }).click();
		await expect(page.getByRole('heading', { name: 'Biscuit', exact: true })).toBeVisible();
		await check('animal-page');
		await page.getByRole('link', { name: /Asleep in ten seconds/ }).click();
		await expect(page.getByRole('button', { name: 'Pin as display photo' })).toBeVisible();
		await check('photo');
		await page.getByRole('button', { name: 'Remove photo' }).click();
		await expect(page.getByRole('button', { name: 'Restore photo' })).toBeVisible();
		await check('photo-removed');
		await page.getByRole('link', { name: 'Biscuit' }).click();
		await page.getByRole('link', { name: 'Removed photos (1)' }).click();
		await expect(page.getByRole('heading', { name: 'Removed photos' })).toBeVisible();
		await check('removed-photos');
		await page.goBack();
		await page.getByRole('link', { name: 'Edit Biscuit' }).click();
		await check('edit-animal');
		await page.goto('/');
		await page.getByRole('link', { name: 'Add photo of Pickle' }).click();
		await expect(page.getByText('Choose photos')).toBeVisible();
		await check('add-photo');

		// Home with one, three, and ten animals. The database is changed directly to keep this short.
		await app.pool.query(`UPDATE foster_care.foster_profile SET litter_id = NULL`);
		await withClient(app.migration, async (client) => {
			const others = `SELECT id FROM platform.animal WHERE name = ANY($1)`;
			const elsewhere = `INSERT INTO platform.person (name, active) VALUES ('Elsewhere', false) RETURNING id`;
			const { rows } = await client.query(elsewhere);
			await client.query(`UPDATE foster_care.foster_assignment SET person_id = $2 WHERE animal_id IN (${others})`, [['Juniper'], rows[0].id]);
		});
		await page.goto('/');
		await check('home-with-another-foster');

		const { SETTINGS_FILE = '', PHOTO_DIRECTORY = '' } = app.environment;
		const { settings } = loadSettings(SETTINGS_FILE);
		await withClient(app.administrator, clearAnimalTables);
		const add = async (from: number, to: number) => {
			const documents = new DocumentStore(PHOTO_DIRECTORY, 25 * 1024 ** 2);
			const preparation = new PhotoPreparation(app.pool, documents, 64);
			const resources = { database: app.pool, documents, preparation, settings };
			for (let index = from; index < to; index++) {
				const person = { id, name: '', roles: ['foster' as const] };
				const cat = madeUpAnimals[index % 4];
				const animal = await addAnimal(resources, person, { name: `Kitten ${index + 1}`, requestKey: randomUUID() });
				// Two have no photo yet.
				if (!cat || index % 5 === 4) continue;
				const drawing = await drawPicture({ coat: cat.coat, pose: index % 3 ? 'portrait' : 'sitting', scene: index % 2 ? 'evening' : 'garden' });
				const file = new File([new Uint8Array(drawing)], 'drawing');
				await addPhoto(resources, person, animal, { file, caption: '', taken: '', requestKey: randomUUID() });
				await preparation.wake();
			}
		};
		for (const [from, to] of [[0, 1], [1, 3], [3, 10]] as const) {
			await add(from, to);
			await page.goto('/');
			await expect(page.getByRole('link', { name: /^Kitten \d+/ })).toHaveCount(to);
			// With more than 8, the table takes the place of the cards.
			await expect(page.locator('.animal-card')).toHaveCount(to > 8 ? 0 : to);
			await check(`home-with-${to}`);
		}
		// The browser reports the form that was refused on purpose, and nothing else.
		expect(problems).toEqual([expect.stringContaining('400 (Bad Request)')]);
	});
}
