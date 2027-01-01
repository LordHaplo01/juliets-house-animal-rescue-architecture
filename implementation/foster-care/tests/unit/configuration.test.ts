import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { checkBodySizeLimit, ConfigurationError, readConfiguration } from '../../src/lib/server/platform/configuration.ts';
import { loadSettings, parseSettings } from '../../src/lib/server/platform/settings.ts';
import { findContactDetails } from '../support/example-check.ts';

const directory = mkdtempSync(join(tmpdir(), 'foster-care-configuration-'));
afterAll(() => rmSync(directory, { recursive: true, force: true }));
const file = (name: string, contents: string) => {
	writeFileSync(join(directory, name), contents);
	return join(directory, name);
};

const valid = {
	ORIGIN: 'https://foster.example',
	DATABASE_HOST: 'database',
	DATABASE_PORT: '5432',
	DATABASE_NAME: 'volunteer_platform',
	DATABASE_APP_USER: 'foster_care_app',
	DATABASE_APP_PASSWORD_FILE: file('password', 'private-password\r\n'),
	OIDC_ISSUER: 'https://sign-in.example/application/o/foster-care/',
	OIDC_CLIENT_ID: 'client',
	OIDC_CLIENT_SECRET_FILE: file('secret', '\uFEFFprivate-secret\n'),
	SETTINGS_FILE: 'settings.yaml',
	PHOTO_DIRECTORY: 'photos'
};

function problems(work: () => unknown): string {
	try {
		work();
	} catch (error) {
		if (error instanceof ConfigurationError) return error.message;
		throw error;
	}
	throw new Error('No problem was found.');
}

test('reads configuration, with secrets from files', () => {
	const configuration = readConfiguration(valid);
	expect(configuration.database.password).toBe('private-password');
	expect(configuration.signIn.clientSecret).toBe('private-secret');
	expect(configuration.signIn.issuer.href).toBe(valid.OIDC_ISSUER);
});

test('accepts the client secret directly, and the file is then not needed', () => {
	const { OIDC_CLIENT_SECRET_FILE: _, ...others } = valid;
	expect(readConfiguration({ ...others, OIDC_CLIENT_SECRET: ' direct-secret ' }).signIn.clientSecret).toBe('direct-secret');
	// A blank value is the same as none, so the file is used.
	expect(readConfiguration({ ...valid, OIDC_CLIENT_SECRET: '' }).signIn.clientSecret).toBe('private-secret');
	expect(problems(() => readConfiguration(others))).toBe('OIDC_CLIENT_SECRET or OIDC_CLIENT_SECRET_FILE is blank.');
});

test('the intake assistant is optional, and a missing or mistyped value only turns it off', () => {
	const read = (INTAKE_ASSISTANT_URL?: string, INTAKE_ASSISTANT_SECRET?: string) => readConfiguration({ ...valid, INTAKE_ASSISTANT_URL, INTAKE_ASSISTANT_SECRET }).intakeAssistant;
	expect(read(' http://assistant:5678/draft ', ' secret ')).toEqual({ address: new URL('http://assistant:5678/draft'), secret: 'secret' });
	for (const [address, secret] of [[], ['', ''], ['http://assistant/'], ['http://assistant/', ' '], [undefined, 'secret'], ['assistant', 'secret'], ['file:///draft', 'secret']]) {
		expect(read(address, secret), address).toBeNull();
	}
});

test('lists every missing value together', () => {
	const message = problems(() => readConfiguration({}));
	for (const name of Object.keys(valid)) expect(message).toContain(`${name} is blank.`);
});

test('refuses blank or missing secret files, bad ports, and insecure addresses, without printing values', () => {
	const message = problems(() =>
		readConfiguration({
			...valid,
			DATABASE_APP_PASSWORD_FILE: file('blank', ' \n'),
			OIDC_CLIENT_SECRET_FILE: join(directory, 'missing'),
			DATABASE_PORT: 'private-port',
			OIDC_ISSUER: 'http://private.example/',
			ORIGIN: 'http://localhost.private.example'
		})
	);
	expect(message.split('\n')).toHaveLength(5);
	expect(message).not.toContain('private');
	expect(message).not.toContain(directory);
});

test('refuses a sign-in provider on this computer when the application has a public address', () => {
	const local = { ...valid, OIDC_ISSUER: 'http://localhost:5174/application/foster-care/' };
	expect(problems(() => readConfiguration(local))).toBe('OIDC_ISSUER must start with https:// when ORIGIN does.');
	expect(() => readConfiguration({ ...local, ORIGIN: 'http://localhost:5173' })).not.toThrow();
});

const settings = (changes: string) => `
organization:
  name: Test Rescue
  timeZone: Europe/Paris
sessions:
  idleDays: 14
  maximumDays: 90
${changes}`;

test('accepts valid settings', () => {
	expect(parseSettings(settings(''))).toEqual({
		organization: { name: 'Test Rescue', timeZone: 'Europe/Paris', units: { weight: 'pounds', temperature: 'fahrenheit' } },
		sessions: { idleDays: 14, maximumDays: 90 },
		photos: { maximumMegabytes: 25, maximumMegapixels: 64 },
		contacts: {},
		health: { metrics: {} }
	});
});

test.each([
	['a blank name', settings('').replace('Test Rescue', '""'), 'organization.name is blank.'],
	['an unknown time zone', settings('').replace('Europe/Paris', 'private-zone'), 'organization.timeZone'],
	['a missing section', 'organization: { name: A, timeZone: Etc/UTC }', 'sessions is missing'],
	['text instead of a number', settings('').replace('14', 'private-number'), 'sessions.idleDays'],
	['zero days', settings('').replace('14', '0'), 'sessions.idleDays is too small.'],
	['too many days', settings('').replace('90', '900'), 'sessions.maximumDays is too large.'],
	['an idle limit above the maximum', settings('').replace('14', '91'), 'idleDays must not be more'],
	['an unknown setting', settings('extra: private-value'), 'extra is not a known setting.'],
	['a repeated setting', settings('sessions: private-value'), 'not valid YAML near line 8'],
	['broken YAML', 'organization: [private-value', 'not valid YAML near line 1'],
	['an empty file', '', 'The settings file is missing']
])('refuses %s without printing the value', (_, contents, expected) => {
	const message = problems(() => parseSettings(contents));
	expect(message).toContain(expected);
	expect(message).not.toContain('private');
});

test('explains a settings file that is not there', () => {
	expect(problems(() => loadSettings(join(directory, 'missing.yaml')))).toContain("can't be read");
});

const example = resolve(import.meta.dirname, '../../config/settings.example.yaml');

test('the public example is valid and has no contact details', () => {
	expect(() => loadSettings(example)).not.toThrow();
	expect(findContactDetails(readFileSync(example, 'utf8'))).toEqual([]);
});

test('the example check notices real-looking contact details', () => {
	for (const text of ['phone: 202-555-0143', 'phone: "+1 (202) 555 0143"', 'phone: 2025550143', 'to: a.person@example.org']) {
		expect(findContactDetails(text)).toHaveLength(1);
	}
	expect(findContactDetails('phone: "phone number here"\nidleDays: 14\nmaximumDays: 90')).toEqual([]);
});

test('the production server must accept a request as large as a photo', () => {
	for (const value of [undefined, '', '512K', '25M', 'Infinity', 'lots']) {
		expect(problems(() => checkBodySizeLimit({ BODY_SIZE_LIMIT: value }, 25))).toBe('BODY_SIZE_LIMIT must be 26M or more.');
	}
	for (const value of ['26M', '26m', '1G', '27262976']) checkBodySizeLimit({ BODY_SIZE_LIMIT: value }, 25);
});

test('photo limits are optional, so an earlier settings file still works', () => {
	const before = 'organization: { name: Test Rescue, timeZone: Etc/UTC }\nsessions: { idleDays: 14, maximumDays: 90 }\n';
	expect(parseSettings(before).photos).toEqual({ maximumMegabytes: 25, maximumMegapixels: 64 });
	expect(parseSettings(`${before}photos: { maximumMegabytes: 10 }`).photos).toEqual({ maximumMegabytes: 10, maximumMegapixels: 64 });
	expect(problems(() => parseSettings(`${before}photos: { maximumMegabytes: 5000 }`))).toBe('photos.maximumMegabytes is too large.');
});
