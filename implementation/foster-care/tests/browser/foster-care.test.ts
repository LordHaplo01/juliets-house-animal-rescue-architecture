import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { withClient } from '../../scripts/postgres.ts';
import { addPerson } from '../../src/lib/server/platform/people.ts';
import { expect, runNode, test } from './application.ts';
import { accountButton, linkedPerson, newAccount, signIn, signOut } from './people.ts';

test.beforeEach(({ app }) => newAccount(app));

test('a new account is refused, linked by command, signed in, and signed out', async ({ app, page }) => {
	const name = `Private Name ${test.info().project.name}`;
	await page.goto('/');
	await expect(page).toHaveURL(/\/sign-in$/);
	await page.getByRole('link', { name: 'Sign in' }).click();

	await expect(page.getByRole('heading', { name: "Your account isn't connected yet" })).toBeVisible();
	const code = (await page.locator('.reference').textContent()) ?? '';
	expect(code).toMatch(/^\w{4}-\w{4}$/);
	expect(page.url()).not.toContain(code);
	await page.goto('/');
	await expect(page).toHaveURL(/\/sign-in$/);

	expect(await app.command('person:add', [name, ''])).toMatchObject({ code: 0 });
	const list = (await app.command('person:list', [])).output;
	const number = new RegExp(`(\\d+)\\. ${name} \\(no role; no sign-in\\)`).exec(list)?.[1] ?? '';
	expect(number).not.toBe('');
	expect(await app.command('role:give', [number, '1'])).toMatchObject({ code: 0 });
	expect(await app.command('sign-in:link', ['WRNG-CDE2', number])).toMatchObject({ code: 1 });
	expect(await app.command('sign-in:link', [code, number])).toMatchObject({ code: 0 });

	await signIn(page);
	await expect(accountButton(page)).toHaveAttribute('aria-label', `${name}, account and appearance`);
	await signOut(page);
	await page.goBack();
	await expect(accountButton(page)).toHaveCount(0);
	await page.goto('/');
	await expect(page).toHaveURL(/\/sign-in$/);

	const { rows } = await app.pool.query(
		`SELECT c.action, c.actor_kind FROM platform.change_event c
		 JOIN platform.person p ON p.id::text = c.entity_id WHERE p.name = $1 ORDER BY c.id`,
		[name]
	);
	expect(rows.map((row) => row.action)).toEqual(['added', 'role given', 'sign-in linked']);
	expect(rows.every((row) => row.actor_kind === 'operator')).toBe(true);
});

test('after a move, the first account to sign in is connected, and the next one is refused', async ({ app, page, context }) => {
	const name = `Moved Foster ${test.info().project.name}`;
	const id = await addPerson(app.pool, { name }, { kind: 'operator' });
	await withClient(app.migration, async (client) => {
		await client.query('DELETE FROM platform.first_sign_in');
		await client.query('INSERT INTO platform.first_sign_in (person_id) VALUES ($1)', [id]);
	});
	await signIn(page);
	await expect(accountButton(page)).toHaveAttribute('aria-label', `${name}, account and appearance`);

	await context.clearCookies();
	newAccount(app);
	await page.goto('/sign-in/start');
	await expect(page.getByRole('heading', { name: "Your account isn't connected yet" })).toBeVisible();
});

test('the command to end sessions signs a person out', async ({ app, page }) => {
	const name = `End Sessions ${test.info().project.name}`;
	await linkedPerson(app, name);
	await signIn(page);
	const list = (await app.command('person:list', [])).output;
	const number = new RegExp(`(\\d+)\\. ${name} `).exec(list)?.[1] ?? '';
	const { code, output } = await app.command('sessions:end', [number]);
	expect(code).toBe(0);
	expect(output).toContain('Ended 1 session.');
	await page.reload();
	await expect(page).toHaveURL(/\/sign-in$/);
});

test('an inactive person is refused', async ({ app, page }) => {
	const id = await linkedPerson(app);
	await signIn(page);
	// Only the migration account can do this until a command exists.
	await withClient(app.migration, (client) =>
		client.query('UPDATE platform.person SET active = false WHERE id = $1', [id])
	);
	await page.reload();
	await expect(page).toHaveURL(/\/sign-in$/);
	await page.getByRole('link', { name: 'Sign in' }).click();
	await expect(page.getByText("This account can't be used right now.")).toBeVisible();
});

test('the session cookie is protected and changes at each sign-in', async ({ app, page, context }) => {
	await linkedPerson(app);
	await signIn(page);
	const find = async () => (await context.cookies()).find((cookie) => cookie.name === '__Host-session');
	const first = await find();
	expect(first).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/', domain: 'localhost' });
	expect((await context.cookies()).some((cookie) => cookie.name === '__Host-sign-in')).toBe(false);
	await page.goto('/sign-in/start');
	await expect(page.getByRole('heading', { name: 'No animals yet' })).toBeVisible();
	expect((await find())?.value).not.toBe(first?.value);
	const old = await context.request.get('/', {
		headers: { cookie: `__Host-session=${first?.value}` },
		maxRedirects: 0
	});
	expect(old.status()).toBe(303);
});

test('nothing private is reachable without signing in, and identity headers are ignored', async ({ request }) => {
	const headers = {
		'x-authentik-uid': 'administrator',
		'x-authentik-username': 'administrator',
		'x-authentik-email': 'administrator@example.com',
		'remote-user': 'administrator',
		'x-forwarded-user': 'administrator'
	};
	for (const path of ['/', '/__data.json', '/animals', '/%61nimals', '/intake', '/intake/past', '/sign-in/other', '/not-a-page']) {
		const response = await request.get(path, { headers, maxRedirects: 0 });
		const text = await response.text();
		expect(text, path).not.toContain('No animals yet');
		if (path === '/__data.json') expect(text).toContain('/sign-in');
		else expect([response.status(), response.headers().location], path).toEqual([303, expect.stringMatching(/^\/sign-in/)]);
	}
	expect((await request.post('/sign-out', { headers, maxRedirects: 0 })).status()).toBeGreaterThanOrEqual(400);
});

test('another website cannot submit a form', async ({ app, page, context }) => {
	await linkedPerson(app);
	await signIn(page);
	const response = await context.request.post('/sign-out', {
		headers: { origin: 'https://elsewhere.example' },
		form: {},
		maxRedirects: 0
	});
	expect(response.status()).toBe(403);
	await page.reload();
	await expect(page.getByRole('heading', { name: 'No animals yet' })).toBeVisible();
});

test('responses carry protective headers', async ({ request }) => {
	const headers = (await request.get('/sign-in')).headers();
	expect(headers['cache-control']).toBe('private, no-store');
	expect(headers['x-content-type-options']).toBe('nosniff');
	expect(headers['content-security-policy']).toContain("default-src 'self'");
	expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
	expect(headers['content-security-policy']).toMatch(/script-src 'self' 'nonce-[^']+'/);
	expect(headers['content-security-policy']).not.toMatch(/unsafe-(inline|eval)/);
});

test('a sign-in that does not match its start is refused', async ({ app, page }) => {
	await linkedPerson(app);
	await page.goto('/sign-in/callback?code=made-up&state=made-up');
	await expect(page.getByText("Sign-in didn't finish.")).toBeVisible();
	app.provider.deny = true;
	await page.getByRole('link', { name: 'Sign in' }).click();
	await expect(page.getByText("Sign-in didn't finish.")).toBeVisible();
	app.provider.deny = false;
	app.provider.fault = 'wrong signature';
	await page.getByRole('link', { name: 'Sign in' }).click();
	await expect(page.getByText("Sign-in didn't finish.")).toBeVisible();
});

test('returns to the page that was asked for, and never to another site', async ({ app, page }) => {
	await linkedPerson(app);
	await page.goto('/?from=link');
	await page.getByRole('link', { name: 'Sign in' }).click();
	await expect(page).toHaveURL(`${app.origin}/?from=link`);
	await page.context().clearCookies();
	await page.goto('/sign-in?returnTo=https://elsewhere.example/');
	await page.getByRole('link', { name: 'Sign in' }).click();
	await expect(page).toHaveURL(`${app.origin}/`);
});

test('a problem at the sign-in service does not affect people already signed in', async ({ app, page, browser }) => {
	await linkedPerson(app);
	await signIn(page);
	app.provider.fault = 'token endpoint error';
	await page.reload();
	await expect(page.getByRole('heading', { name: 'No animals yet' })).toBeVisible();
	const other = await browser.newContext({ baseURL: app.origin });
	const visitor = await other.newPage();
	await visitor.goto('/sign-in/start');
	await expect(visitor.getByText("Sign-in isn't available right now.")).toBeVisible();
	await other.close();
});

test('explains when the database is unavailable, and recovers', async ({ app, page, request }) => {
	await linkedPerson(app);
	await signIn(page);
	await app.stopDatabase();
	try {
		const response = await page.goto('/');
		expect(response?.status()).toBe(503);
		await expect(page.getByRole('heading', { name: "Foster Care isn't available right now." })).toBeVisible();
		expect((await request.get('/health')).status()).toBe(503);
	} finally {
		await app.startDatabase();
	}
	await expect.poll(async () => (await request.get('/health')).status()).toBe(200);
	await page.goto('/');
	await expect(page.getByRole('heading', { name: 'No animals yet' })).toBeVisible();
});

test('refuses to start with invalid settings, without printing the value', async ({ app }) => {
	const file = join(app.environment.SETTINGS_FILE ?? '', '../invalid.yaml');
	writeFileSync(file, 'organization: { name: private-value, timeZone: private-zone }');
	const { code, output } = await runNode(['build'], { ...app.environment, SETTINGS_FILE: file, PORT: '0' });
	expect(code).not.toBe(0);
	expect(output).toContain('organization.timeZone is not a known time zone name.');
	expect(output).toContain('sessions is missing');
	expect(output).not.toContain('private-');
});

test('the production build has no test sign-in, and refuses one when it is not on localhost', async ({ app }) => {
	const root = resolve(import.meta.dirname, '../..');
	const provider = readFileSync(join(root, 'tests/support/sign-in-provider.ts'), 'utf8');
	const files = readdirSync(join(root, 'build'), { recursive: true, encoding: 'utf8' }).filter((file) => /\.(js|json|map|html)$/.test(file));
	expect(files.length).toBeGreaterThan(10);
	for (const text of ['TestSignInProvider', 'test-client', 'works only for an application on localhost', 'token endpoint error']) {
		expect(provider).toContain(text);
		for (const file of files) expect(readFileSync(join(root, 'build', file), 'utf8').includes(text), `${file}: ${text}`).toBe(false);
	}
	const { code, output } = await runNode(['build'], { ...app.environment, ORIGIN: 'https://foster.example', PORT: '0' });
	expect(code).not.toBe(0);
	expect(output).toContain('OIDC_ISSUER must start with https:// when ORIGIN does.');
});

for (const scheme of ['light', 'dark'] as const) {
	test(`every page is accessible and fits in ${scheme} mode`, async ({ app, page }) => {
		const problems: string[] = [];
		page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
		page.on('pageerror', (error) => problems.push(error.message));
		await page.emulateMedia({ colorScheme: scheme });

		const check = async (name: string) => {
			const { violations } = await new AxeBuilder({ page })
				.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
				.analyze();
			expect(violations.map((violation) => `${name}: ${violation.id}`)).toEqual([]);
			// 320 pixels wide is the same as enlarging a 1280-pixel page to 400%.
			const size = page.viewportSize();
			await page.setViewportSize({ width: 320, height: 640 });
			const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
			expect(overflow, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
			if (size) await page.setViewportSize(size);
			await page.screenshot({ path: `test-results/pages/${test.info().project.name}-${scheme}-${name}.png` });
		};

		await page.goto('/sign-in?message=signed-out');
		// The bar has no links or account button here.
		await expect(page.locator('header.site')).toContainText('Foster Care');
		await expect(page.locator('header.site').locator('a, summary')).toHaveCount(0);
		await check('sign-in');
		await page.goto('/sign-in/start');
		await expect(page.getByRole('heading', { name: "Your account isn't connected yet" })).toBeVisible();
		await check('not-linked');
		await linkedPerson(app);
		await signIn(page);
		await check('home');
		await accountButton(page).click();
		await expect(page.getByRole('group', { name: 'Appearance' })).toBeVisible();
		await check('account-menu');
		expect(problems).toEqual([]);
		await page.goto('/not-a-page');
		await expect(page.getByRole('heading', { name: "This page doesn't exist" })).toBeVisible();
		await check('not-found');
	});
}

test('a chosen appearance stays after reloading, and can follow the device again', async ({ app, page }) => {
	await linkedPerson(app);
	await page.emulateMedia({ colorScheme: 'light' });
	await signIn(page);
	const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
	const light = await background();
	await accountButton(page).click();
	await page.getByRole('radio', { name: 'Dark' }).check();
	const dark = await background();
	expect(dark).not.toBe(light);
	await page.reload();
	await accountButton(page).click();
	await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
	expect(await background()).toBe(dark);
	await page.getByRole('radio', { name: 'Auto' }).check();
	expect(await background()).toBe(light);
});

test('everything works with a keyboard', async ({ app, page }) => {
	await linkedPerson(app);
	await page.goto('/sign-in');
	await page.keyboard.press('Tab');
	await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(page.getByRole('link', { name: 'Sign in' })).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('heading', { name: 'No animals yet' })).toBeVisible();
	await accountButton(page).focus();
	await page.keyboard.press('Enter');
	// From the chosen appearance to "Sign out"
	await page.keyboard.press('Tab');
	await expect(page.getByRole('radio', { name: 'Auto' })).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(page.getByRole('button', { name: 'Sign out' })).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page.getByText("You're signed out of Foster Care.")).toBeVisible();
});

test('works without scripts', async ({ app, browser }) => {
	await linkedPerson(app);
	const context = await browser.newContext({ baseURL: app.origin, javaScriptEnabled: false });
	const page = await context.newPage();
	await signIn(page);
	await accountButton(page).click();
	// Choosing an appearance needs scripts, so only signing out is offered.
	await expect(page.getByRole('group', { name: 'Appearance' })).toHaveCount(0);
	await page.getByRole('button', { name: 'Sign out' }).click();
	await expect(page.getByText("You're signed out of Foster Care.")).toBeVisible();
	await context.close();
});

test('the account menu closes with Escape and a click outside, and returns to its button', async ({ app, page }) => {
	await linkedPerson(app);
	await signIn(page);
	const menu = page.locator('.account-menu');
	const main = page.getByRole('navigation', { name: 'Main' });
	await expect(main.getByRole('link')).toHaveText(['Animals', 'Intake']);
	await expect(main.locator('[aria-current]')).toHaveText(['Animals']);
	await expect(main.locator('[aria-current]')).toHaveAttribute('aria-current', 'page');
	await expect(page.locator('footer')).toHaveCount(0);
	await expect(menu).toBeHidden();
	await accountButton(page).click();
	await page.getByRole('radio', { name: 'Auto' }).focus();
	await page.keyboard.press('Escape');
	await expect(menu).toBeHidden();
	await expect(accountButton(page)).toBeFocused();
	await accountButton(page).click();
	await expect(menu).toBeVisible();
	// Near its left edge, because the open menu covers part of it on a phone
	await page.getByRole('heading', { name: 'Your fosters' }).click({ position: { x: 5, y: 5 } });
	await expect(menu).toBeHidden();
	await expect(accountButton(page)).toBeFocused();
	// Selecting something else goes there instead.
	await accountButton(page).click();
	await page.getByRole('link', { name: 'Add animal' }).click();
	await expect(page.getByRole('heading', { name: "Who's joining you?" })).toBeVisible();
	await expect(menu).toBeHidden();
	await expect(main.locator('[aria-current]')).toHaveText(['Animals']);
	await expect(main.locator('[aria-current]')).toHaveAttribute('aria-current', 'true');
});

test('the fonts come from the application', async ({ app, page }) => {
	const fonts: string[] = [];
	page.on('response', (response) => response.request().resourceType() === 'font' && fonts.push(response.url()));
	await page.goto('/sign-in', { waitUntil: 'networkidle' });
	const loaded = await page.evaluate(async () => {
		await document.fonts.ready;
		return [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family.replaceAll('"', ''));
	});
	expect(loaded.sort()).toEqual(['Atkinson Hyperlegible Next', 'Bricolage Grotesque']);
	expect(fonts).toHaveLength(2);
	for (const font of fonts) expect(new URL(font).origin).toBe(app.origin);
	for (const name of ['atkinson-hyperlegible-next', 'bricolage-grotesque']) {
		expect(await (await page.request.get(`/licenses/${name}.txt`)).text()).toContain('SIL Open Font License');
	}
});

test('the log has no names, accounts, addresses, or secrets', async ({ app, page }) => {
	await page.goto('/sign-in/start');
	await expect(page.locator('.reference')).toBeVisible();
	await linkedPerson(app);
	await signIn(page);
	const log = app.log();
	expect(log).toContain('signed_in');
	expect(log).toContain('sign_in_refused');
	for (const text of ['Private Name', 'Test Foster', 'private-subject', app.provider.clientSecret, app.provider.issuer]) {
		expect(log).not.toContain(text);
	}
	expect(log).not.toMatch(/code=|state=|__Host-/);
});

// Last, because it uses up the limit for this address.
test('too many sign-in attempts are slowed down', async ({ request }) => {
	let location = '';
	for (let attempt = 0; attempt <= 60 && !location.includes('busy'); attempt++) {
		location = (await request.get('/sign-in/start', { maxRedirects: 0 })).headers().location ?? '';
	}
	expect(location).toBe('/sign-in?message=busy');
});
