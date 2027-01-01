import { randomBytes } from 'node:crypto';
import type { Page } from '@playwright/test';
import { addPerson, giveRole, type Role } from '../../src/lib/server/platform/people.ts';
import { linkSignIn, rememberUnlinkedAccount } from '../../src/lib/server/platform/sign-in-links.ts';
import { expect, type TestApplication } from './application.ts';

const operator = { kind: 'operator' } as const;

/** The next sign-in uses an account that nobody has used before. */
export function newAccount(app: TestApplication) {
	app.provider.fault = undefined;
	app.provider.deny = false;
	app.provider.subject = `private-subject-${randomBytes(6).toString('hex')}`;
}

/** Adds a person whose account is already linked. */
export async function linkedPerson(app: TestApplication, name = 'Test Foster', roles: Role[] = ['foster']) {
	const id = await addPerson(app.pool, { name }, operator);
	for (const role of roles) await giveRole(app.pool, id, role, operator);
	const account = { issuer: app.provider.issuer, subject: app.provider.subject };
	await linkSignIn(app.pool, await rememberUnlinkedAccount(app.pool, account), id, operator);
	return id;
}

export async function signIn(page: Page) {
	await page.goto('/');
	await page.getByRole('link', { name: 'Sign in' }).click();
	await expect(page.getByRole('heading', { name: 'Your fosters' })).toBeVisible();
}

/** The round button with the person's initial. Browsers give it a role that differs, so it is found by its class. */
export const accountButton = (page: Page) => page.locator('.account summary');

export async function signOut(page: Page) {
	await accountButton(page).click();
	await page.getByRole('button', { name: 'Sign out' }).click();
	await expect(page.getByText("You're signed out of Foster Care.")).toBeVisible();
}
