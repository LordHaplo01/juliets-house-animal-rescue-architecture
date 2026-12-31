import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import {
	decodeAttempt,
	encodeAttempt,
	safeReturnPath,
	SignIn,
	SignInFailedError,
	SignInUnavailableError
} from '../../src/lib/server/platform/sign-in.ts';
import { type Fault, TestSignInProvider } from '../support/sign-in-provider.ts';

const origin = 'http://localhost:5199';
const provider = new TestSignInProvider(`${origin}/sign-in/callback`);
let signIn: SignIn;

beforeAll(() => provider.start());
afterAll(() => provider.stop());
beforeEach(() => {
	provider.fault = undefined;
	provider.deny = false;
	provider.subject = 'account-1';
	signIn = connect();
});

function connect(clientSecret = provider.clientSecret) {
	return new SignIn({ issuer: new URL(provider.issuer), clientId: provider.clientId, clientSecret }, origin);
}

test('returns the issuer and subject after a complete sign-in', async () => {
	const { location, attempt } = await signIn.start('/animals?page=2');
	const returned = await provider.authorize(location);
	expect(await signIn.finish(returned.search, attempt)).toEqual({ issuer: provider.issuer, subject: 'account-1' });
	expect(attempt.returnTo).toBe('/animals?page=2');
});

test('sends state, nonce, and PKCE, and asks only for the account identifier', async () => {
	const { location, attempt } = await signIn.start('/');
	expect(location.searchParams.get('state')).toBe(attempt.state);
	expect(location.searchParams.get('nonce')).toBe(attempt.nonce);
	expect(location.searchParams.get('code_challenge_method')).toBe('S256');
	expect(location.searchParams.get('scope')).toBe('openid');
	expect(location.href).not.toContain(attempt.verifier);
	const second = await signIn.start('/');
	expect(second.attempt.state).not.toBe(attempt.state);
	expect(second.attempt.nonce).not.toBe(attempt.nonce);
	expect(second.attempt.verifier).not.toBe(attempt.verifier);
});

test.each<Fault>([
	'wrong signature',
	'wrong nonce',
	'wrong audience',
	'wrong issuer',
	'expired token',
	'no identity token'
])('refuses a result with this fault: %s', async (fault) => {
	const { location, attempt } = await signIn.start('/');
	const returned = await provider.authorize(location);
	provider.fault = fault;
	await expect(signIn.finish(returned.search, attempt)).rejects.toBeInstanceOf(SignInFailedError);
});

test('refuses a different state, a different verifier, and a code used twice', async () => {
	const { location, attempt } = await signIn.start('/');
	const other = (await signIn.start('/')).attempt;
	const first = await provider.authorize(location);
	await expect(signIn.finish(first.search, { ...attempt, state: other.state })).rejects.toBeInstanceOf(SignInFailedError);
	await expect(signIn.finish(first.search, { ...attempt, verifier: other.verifier })).rejects.toBeInstanceOf(
		SignInFailedError
	);
	const second = await provider.authorize(location);
	await signIn.finish(second.search, attempt);
	await expect(signIn.finish(second.search, attempt)).rejects.toBeInstanceOf(SignInFailedError);
});

test('refuses a wrong client secret and a sign-in that was denied', async () => {
	const wrong = connect('wrong-secret');
	const started = await wrong.start('/');
	const returned = await provider.authorize(started.location);
	await expect(wrong.finish(returned.search, started.attempt)).rejects.toBeInstanceOf(SignInFailedError);

	provider.deny = true;
	const denied = await signIn.start('/');
	const refused = await provider.authorize(denied.location);
	await expect(signIn.finish(refused.search, denied.attempt)).rejects.toBeInstanceOf(SignInFailedError);
});

test('reports an unavailable provider, and recovers when it returns', async () => {
	const { location, attempt } = await signIn.start('/');
	const returned = await provider.authorize(location);
	provider.fault = 'token endpoint error';
	await expect(signIn.finish(returned.search, attempt)).rejects.toBeInstanceOf(SignInUnavailableError);

	const temporary = new TestSignInProvider(`${origin}/sign-in/callback`);
	await temporary.start();
	const issuer = new URL(temporary.issuer);
	await temporary.stop();
	const settings = { issuer, clientId: provider.clientId, clientSecret: provider.clientSecret };
	const offline = new SignIn(settings, origin);
	await expect(offline.start('/')).rejects.toBeInstanceOf(SignInUnavailableError);
	settings.issuer = new URL(provider.issuer);
	await expect(offline.start('/')).resolves.toBeDefined();
});

test('keeps attempt values intact in a cookie and ignores damaged ones', async () => {
	const { attempt } = await signIn.start('/');
	expect(decodeAttempt(encodeAttempt(attempt))).toEqual(attempt);
	expect(decodeAttempt(undefined)).toBeNull();
	expect(decodeAttempt('not-a-real-value')).toBeNull();
	expect(decodeAttempt(encodeAttempt({ ...attempt, state: '' }))).toBeNull();
	expect(decodeAttempt(encodeAttempt({ ...attempt, returnTo: 'https://elsewhere.example' }))?.returnTo).toBe('/');
});

test.each([
	[undefined, '/'],
	['', '/'],
	['/', '/'],
	['/animals/1?tab=weight', '/animals/1?tab=weight'],
	['https://elsewhere.example/', '/'],
	['//elsewhere.example', '/'],
	['/\\elsewhere.example', '/'],
	['/\t/elsewhere.example', '/'],
	['/.//elsewhere.example', '/'],
	['/x/..//elsewhere.example', '/'],
	['javascript:alert(1)', '/'],
	['/sign-in', '/'],
	['/sign-out', '/']
])('returns only to a page in the application: %j', (path, expected) => {
	expect(safeReturnPath(path)).toBe(expected);
});
