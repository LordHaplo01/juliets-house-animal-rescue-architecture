import { createHash, generateKeyPairSync, type KeyObject, randomBytes, sign } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/** Ways the provider can misbehave, to prove that the application refuses the result. */
export type Fault =
	| 'wrong signature'
	| 'wrong nonce'
	| 'wrong audience'
	| 'wrong issuer'
	| 'expired token'
	| 'no identity token'
	| 'token endpoint error';

/**
 * A small OpenID Connect provider for tests and "npm run try". It signs in anyone
 * who asks, so it works only for an application on this computer. It
 * checks the client, redirect address, one-time code, and PKCE, as a real one does.
 */
export class TestSignInProvider {
	readonly clientId = 'test-client';
	readonly clientSecret = randomBytes(18).toString('base64url');
	/** The account that signs in next. */
	subject = 'test-subject';
	fault: Fault | undefined;
	/** Refuses sign-in, like someone pressing Cancel. */
	deny = false;
	lastAuthorization: URLSearchParams | undefined;

	readonly #redirectUri: string;
	readonly #keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
	readonly #otherKeys = generateKeyPairSync('rsa', { modulusLength: 2048 });
	readonly #codes = new Map<string, { nonce: string; challenge: string; subject: string }>();
	readonly #server = createServer((request, response) => {
		this.#answer(request, response).catch(() => response.writeHead(500).end());
	});

	constructor(redirectUri: string) {
		if (new URL(redirectUri).hostname !== 'localhost') {
			throw new Error('The test sign-in provider works only for an application on localhost.');
		}
		this.#redirectUri = redirectUri;
	}

	get issuer(): string {
		return `http://localhost:${(this.#server.address() as AddressInfo).port}/application/foster-care/`;
	}

	/** The address it listens on, which is always this computer. */
	get address(): AddressInfo {
		return this.#server.address() as AddressInfo;
	}

	start(port = 0): Promise<void> {
		return new Promise((resolve, reject) => {
			this.#server.once('error', reject);
			this.#server.listen(port, 'localhost', resolve);
		});
	}

	stop(): Promise<void> {
		this.#server.closeAllConnections();
		return new Promise((resolve) => this.#server.close(() => resolve()));
	}

	/** What the browser does: visit the sign-in page and return with a code. */
	async authorize(location: URL): Promise<URL> {
		const response = await fetch(location, { redirect: 'manual' });
		const target = response.headers.get('location');
		if (!target) throw new Error(`The provider refused the request: ${await response.text()}`);
		return new URL(target);
	}

	async #answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
		// Another website can point its own name at this computer. Only "localhost" is answered.
		if (request.headers.host !== new URL(this.issuer).host) return void response.writeHead(403).end();
		const url = new URL(request.url ?? '/', this.issuer);
		const base = new URL(this.issuer).pathname;
		if (url.pathname === `${base}.well-known/openid-configuration`) {
			return json(response, 200, {
				issuer: this.issuer,
				authorization_endpoint: `${this.issuer}authorize`,
				token_endpoint: `${this.issuer}token`,
				jwks_uri: `${this.issuer}keys`,
				response_types_supported: ['code'],
				subject_types_supported: ['public'],
				id_token_signing_alg_values_supported: ['RS256'],
				code_challenge_methods_supported: ['S256']
			});
		}
		if (url.pathname === `${base}keys`) {
			const key = this.#keys.publicKey.export({ format: 'jwk' });
			return json(response, 200, { keys: [{ ...key, kid: 'test-key', alg: 'RS256', use: 'sig' }] });
		}
		if (url.pathname === `${base}authorize`) return this.#authorize(url.searchParams, response);
		if (url.pathname === `${base}token` && request.method === 'POST') return this.#token(request, response);
		response.writeHead(404).end();
	}

	#authorize(query: URLSearchParams, response: ServerResponse): void {
		this.lastAuthorization = query;
		const valid =
			query.get('client_id') === this.clientId &&
			query.get('redirect_uri') === this.#redirectUri &&
			query.get('response_type') === 'code' &&
			query.get('scope')?.split(' ').includes('openid') &&
			query.get('code_challenge_method') === 'S256' &&
			query.get('code_challenge') &&
			query.get('state') &&
			query.get('nonce');
		if (!valid) return void response.writeHead(400).end('Invalid request');

		const target = new URL(this.#redirectUri);
		target.searchParams.set('state', query.get('state') ?? '');
		if (this.deny) {
			target.searchParams.set('error', 'access_denied');
		} else {
			const code = randomBytes(18).toString('base64url');
			this.#codes.set(code, {
				nonce: query.get('nonce') ?? '',
				challenge: query.get('code_challenge') ?? '',
				subject: this.subject
			});
			target.searchParams.set('code', code);
		}
		response.writeHead(302, { location: target.href }).end();
	}

	async #token(request: IncomingMessage, response: ServerResponse): Promise<void> {
		let body = '';
		for await (const chunk of request) body += chunk;
		if (this.fault === 'token endpoint error') return json(response, 503, { error: 'temporarily_unavailable' });
		const form = new URLSearchParams(body);
		const code = this.#codes.get(form.get('code') ?? '');
		this.#codes.delete(form.get('code') ?? '');
		const challenge = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url');
		if (form.get('client_id') !== this.clientId || form.get('client_secret') !== this.clientSecret) {
			return json(response, 401, { error: 'invalid_client' });
		}
		if (!code || code.challenge !== challenge || form.get('redirect_uri') !== this.#redirectUri) {
			return json(response, 400, { error: 'invalid_grant' });
		}
		const now = Math.floor(Date.now() / 1000);
		const expired = this.fault === 'expired token';
		const idToken = signToken(
			{
				iss: this.fault === 'wrong issuer' ? 'http://localhost:1/' : this.issuer,
				sub: code.subject,
				aud: this.fault === 'wrong audience' ? 'another-client' : this.clientId,
				nonce: this.fault === 'wrong nonce' ? 'another-nonce' : code.nonce,
				iat: expired ? now - 7200 : now,
				exp: expired ? now - 3600 : now + 300
			},
			this.fault === 'wrong signature' ? this.#otherKeys.privateKey : this.#keys.privateKey
		);
		json(response, 200, {
			access_token: randomBytes(18).toString('base64url'),
			token_type: 'Bearer',
			expires_in: 300,
			...(this.fault === 'no identity token' ? {} : { id_token: idToken })
		});
	}
}

function signToken(claims: object, key: KeyObject): string {
	const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
	const content = `${encode({ alg: 'RS256', typ: 'JWT', kid: 'test-key' })}.${encode(claims)}`;
	return `${content}.${sign('sha256', Buffer.from(content), key).toString('base64url')}`;
}

function json(response: ServerResponse, status: number, body: object): void {
	response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
}
