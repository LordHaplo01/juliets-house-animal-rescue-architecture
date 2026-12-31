import * as oidc from 'openid-client';
import { z } from 'zod';
import type { SignInConfiguration } from './configuration.ts';
import type { Account } from './sign-in-links.ts';

/** One-time values that connect the start of a sign-in to its end. Kept in a short-lived cookie. */
const attemptSchema = z.strictObject({
	state: z.string().min(20),
	nonce: z.string().min(20),
	verifier: z.string().min(43),
	returnTo: z.string()
});
export type SignInAttempt = z.infer<typeof attemptSchema>;

export class SignInUnavailableError extends Error {
	override name = 'SignInUnavailableError';
}

export class SignInFailedError extends Error {
	override name = 'SignInFailedError';
}

/**
 * OpenID Connect sign-in. Nothing outside this module knows which provider is
 * used, and no identity is ever read from request headers.
 */
export class SignIn {
	readonly #settings: SignInConfiguration;
	readonly #redirectUri: string;
	#provider: Promise<oidc.Configuration> | undefined;

	constructor(settings: SignInConfiguration, origin: string) {
		this.#settings = settings;
		this.#redirectUri = `${origin}/sign-in/callback`;
	}

	/** Returns the provider's sign-in page and the values to keep until the person returns. */
	async start(returnTo: string): Promise<{ location: URL; attempt: SignInAttempt }> {
		const provider = await this.#connect();
		const attempt = {
			state: oidc.randomState(),
			nonce: oidc.randomNonce(),
			verifier: oidc.randomPKCECodeVerifier(),
			returnTo: safeReturnPath(returnTo)
		};
		const location = oidc.buildAuthorizationUrl(provider, {
			redirect_uri: this.#redirectUri,
			// Only the account identifier is needed, so name and email are not requested.
			scope: 'openid',
			state: attempt.state,
			nonce: attempt.nonce,
			code_challenge: await oidc.calculatePKCECodeChallenge(attempt.verifier),
			code_challenge_method: 'S256'
		});
		return { location, attempt };
	}

	/** Exchanges the one-time code and checks the result. Tokens are discarded on return. */
	async finish(search: string, attempt: SignInAttempt): Promise<Account> {
		const provider = await this.#connect();
		try {
			const tokens = await oidc.authorizationCodeGrant(provider, new URL(this.#redirectUri + search), {
				expectedState: attempt.state,
				expectedNonce: attempt.nonce,
				pkceCodeVerifier: attempt.verifier,
				idTokenExpected: true
			});
			const claims = tokens.claims();
			if (!claims) throw new SignInFailedError();
			return { issuer: claims.iss, subject: claims.sub };
		} catch (error) {
			if (isNetworkProblem(error)) throw new SignInUnavailableError(undefined, { cause: error });
			throw new SignInFailedError(undefined, { cause: error });
		}
	}

	#connect(): Promise<oidc.Configuration> {
		// The provider may be down when the application starts, so this is tried again when needed.
		this.#provider ??= this.#discover().catch((error) => {
			this.#provider = undefined;
			throw new SignInUnavailableError(undefined, { cause: error });
		});
		return this.#provider;
	}

	#discover(): Promise<oidc.Configuration> {
		const { issuer, clientId, clientSecret } = this.#settings;
		// The library checks the signature of the identity token only when asked to.
		const execute = [oidc.enableNonRepudiationChecks];
		// Configuration allows http only for a provider on this computer.
		if (issuer.protocol === 'http:') execute.push(oidc.allowInsecureRequests);
		return oidc.discovery(issuer, clientId, clientSecret, undefined, { execute, timeout: 10 });
	}
}

function isNetworkProblem(error: unknown): boolean {
	if (!(error instanceof Error)) return false;
	if (error.name === 'TimeoutError' || error.name === 'AbortError') return true;
	if (error instanceof TypeError && error.message === 'fetch failed') return true;
	if (error.cause instanceof Response) return error.cause.status >= 500;
	return isNetworkProblem(error.cause);
}

export function encodeAttempt(attempt: SignInAttempt): string {
	return Buffer.from(JSON.stringify(attempt)).toString('base64url');
}

export function decodeAttempt(value: string | undefined): SignInAttempt | null {
	if (!value) return null;
	try {
		const attempt = attemptSchema.parse(JSON.parse(Buffer.from(value, 'base64url').toString('utf8')));
		return { ...attempt, returnTo: safeReturnPath(attempt.returnTo) };
	} catch {
		return null;
	}
}

/** Allows only pages in this application, so a link can't send someone to another site. */
export function safeReturnPath(path: string | null | undefined): string {
	const base = 'http://application.invalid';
	if (!path?.startsWith('/') || !URL.canParse(path, base)) return '/';
	const url = new URL(path, base);
	if (url.origin !== base || url.pathname.startsWith('//') || url.pathname.startsWith('/sign-')) return '/';
	return url.pathname + url.search;
}
