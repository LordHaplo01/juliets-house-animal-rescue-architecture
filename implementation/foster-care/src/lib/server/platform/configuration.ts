import { readFileSync } from 'node:fs';

/** A problem an operator must fix. The message never contains the value. */
export class ConfigurationError extends Error {
	override name = 'ConfigurationError';
	readonly problems: string[];

	constructor(problems: string[]) {
		super(problems.join('\n'));
		this.problems = problems;
	}
}

export interface DatabaseConfiguration {
	host: string;
	port: number;
	database: string;
	user: string;
	password: string;
}

export interface SignInConfiguration {
	issuer: URL;
	clientId: string;
	clientSecret: string;
}

/** An optional service that drafts the intake form. */
export interface AssistantConfiguration {
	address: URL;
	secret: string;
}

export interface Configuration {
	origin: string;
	database: DatabaseConfiguration;
	signIn: SignInConfiguration;
	settingsFile: string;
	/** Where photos are kept. */
	photoDirectory: string;
	/** Null if it is not set up. Everything else works without it. */
	intakeAssistant: AssistantConfiguration | null;
}

export type Environment = Record<string, string | undefined>;

export function readDatabaseConfiguration(environment: Environment): DatabaseConfiguration {
	return collect((read) => database(read), environment);
}

/** The same database, for the account that applies migrations. Only the server's start command uses this. */
export function readMigrationConfiguration(environment: Environment, user: string): DatabaseConfiguration {
	return collect((read) => ({ ...place(read), user, password: read.secret('DATABASE_MIGRATION_PASSWORD_FILE') }), environment);
}

/** Reads everything the application needs, reporting all problems together. */
export function readConfiguration(environment: Environment): Configuration {
	return collect(
		(read) => ({
			origin: read.origin(),
			database: database(read),
			signIn: {
				issuer: read.address('OIDC_ISSUER'),
				clientId: read.text('OIDC_CLIENT_ID'),
				clientSecret: read.secretOrFile('OIDC_CLIENT_SECRET')
			},
			settingsFile: read.text('SETTINGS_FILE'),
			photoDirectory: read.text('PHOTO_DIRECTORY'),
			intakeAssistant: readIntakeAssistant(environment)
		}),
		environment
	);
}

/**
 * The assistant is optional, so a missing or mistyped value turns it off and never stops
 * the application from starting. It is on a private network, so plain http is accepted.
 */
function readIntakeAssistant(environment: Environment): AssistantConfiguration | null {
	const text = environment.INTAKE_ASSISTANT_URL?.trim() ?? '';
	const secret = environment.INTAKE_ASSISTANT_SECRET?.trim() ?? '';
	if (!secret || !URL.canParse(text)) return null;
	const address = new URL(text);
	return /^https?:$/.test(address.protocol) && !address.username && !address.password ? { address, secret } : null;
}

/**
 * The production server refuses anything larger than BODY_SIZE_LIMIT, which is only
 * 512 KB unless it is set. Then almost every photo would fail, so this is checked at the start.
 */
export function checkBodySizeLimit(environment: Environment, maximumMegabytes: number): void {
	const [, amount, unit = ''] = /^(\d+)([KMG]?)$/i.exec(environment.BODY_SIZE_LIMIT?.trim() ?? '') ?? [];
	const bytes = Number(amount ?? 0) * 1024 ** ' KMG'.indexOf(unit.toUpperCase() || ' ');
	const needed = maximumMegabytes + 1;
	if (bytes < needed * 1024 ** 2) throw new ConfigurationError([`BODY_SIZE_LIMIT must be ${needed}M or more.`]);
}

const place = (read: Reader) => ({
	host: read.text('DATABASE_HOST'),
	port: read.port('DATABASE_PORT'),
	database: read.text('DATABASE_NAME')
});

function database(read: Reader): DatabaseConfiguration {
	return {
		...place(read),
		user: read.text('DATABASE_APP_USER'),
		password: read.secret('DATABASE_APP_PASSWORD_FILE')
	};
}

function collect<T>(build: (read: Reader) => T, environment: Environment): T {
	const read = new Reader(environment);
	const result = build(read);
	if (read.problems.length > 0) throw new ConfigurationError(read.problems);
	return result;
}

class Reader {
	readonly problems: string[] = [];
	readonly #environment: Environment;

	constructor(environment: Environment) {
		this.#environment = environment;
	}

	text(name: string): string {
		const value = this.#environment[name]?.trim() ?? '';
		if (value === '') this.problems.push(`${name} is blank.`);
		return value;
	}

	port(name: string): number {
		const text = this.text(name);
		const port = Number(text);
		if (text !== '' && !(Number.isInteger(port) && port > 0 && port < 65536)) {
			this.problems.push(`${name} must be a port number.`);
		}
		return port;
	}

	/** A sign-in provider on this computer is only for an application on this computer. */
	origin(): string {
		const origin = this.address('ORIGIN');
		const localProvider = /^http:\/\/(localhost|127\.0\.0\.1)[:/]/i.test(this.#environment.OIDC_ISSUER?.trim() ?? '');
		if (origin.protocol === 'https:' && localProvider) {
			this.problems.push('OIDC_ISSUER must start with https:// when ORIGIN does.');
		}
		return origin.origin;
	}

	/** An https address. Plain http is accepted only for this computer. */
	address(name: string): URL {
		const fallback = new URL('https://invalid.invalid');
		const text = this.text(name);
		if (text === '') return fallback;
		const url = URL.canParse(text) ? new URL(text) : undefined;
		const local = url?.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
		if (!url || !(url.protocol === 'https:' || local) || url.username || url.password || url.search || url.hash) {
			this.problems.push(`${name} must be a full address that starts with https://.`);
			return fallback;
		}
		return url;
	}

	/** Takes a secret from the variable itself, or else from the file named by the variable that ends in _FILE. */
	secretOrFile(name: string): string {
		const value = this.#environment[name]?.trim();
		if (value) return value;
		if (this.#environment[`${name}_FILE`]?.trim()) return this.secret(`${name}_FILE`);
		this.problems.push(`${name} or ${name}_FILE is blank.`);
		return '';
	}

	/** Reads a secret from the file that the variable names. */
	secret(name: string): string {
		const file = this.text(name);
		if (file === '') return '';
		let value = '';
		try {
			value = readFileSync(file, 'utf8').replace(/^\uFEFF/, '').trim();
		} catch {
			this.problems.push(`The file named by ${name} can't be read.`);
			return '';
		}
		if (value === '') this.problems.push(`The file named by ${name} is blank.`);
		return value;
	}
}
