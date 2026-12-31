import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';

/**
 * Runs everything on this computer with one local foster and the test sign-in
 * provider. Run it as often as you like. It starts with Node's own features only,
 * so it can also explain missing packages.
 */
const address = 'http://localhost:5173';
const providerPort = 5174;
const directory = join(import.meta.dirname, '..');
const say = console.log.bind(console);

/** Undone in reverse order. Only what this command started is stopped. */
const cleanup: (() => Promise<unknown>)[] = [];
let stopping: Promise<void> | undefined;

function stopAll(): Promise<void> {
	return (stopping ??= (async () => {
		for (const undo of cleanup.reverse()) await undo().catch(() => (process.exitCode = 1));
	})());
}

class Problem extends Error {}

function inUse(port: number): Promise<boolean> {
	const answers = (host: string) =>
		new Promise<boolean>((resolve) => {
			const socket = connect({ port, host, timeout: 1000 });
			const finish = (result: boolean) => () => (socket.destroy(), resolve(result));
			socket.on('connect', finish(true)).on('error', finish(false)).on('timeout', finish(false));
		});
	return Promise.all([answers('127.0.0.1'), answers('::1')]).then((results) => results.includes(true));
}

/** True when every package this version needs is installed, at the exact version. */
function packagesInstalled(): boolean {
	const read = (path: string) => JSON.parse(readFileSync(join(directory, path), 'utf8'));
	const { dependencies, devDependencies } = read('package.json');
	return Object.entries({ ...dependencies, ...devDependencies }).every(([name, version]) => {
		const manifest = `node_modules/${name}/package.json`;
		return existsSync(join(directory, manifest)) && read(manifest).version === version;
	});
}

async function start(): Promise<void> {
	if (Number(process.versions.node.split('.')[0]) !== 26) {
		throw new Problem(`This needs Node.js 26 but found ${process.versions.node}, so install version 26 and try again.`);
	}
	// Checked before anything starts, so a second copy never disturbs the first.
	for (const port of [5173, providerPort]) {
		if (await inUse(port)) {
			throw new Problem(
				`Port ${port} is already in use, so Foster Care may be open in another window: use ${address}, or press Ctrl+C there and try again.`
			);
		}
	}
	if (!packagesInstalled()) {
		say('Installing packages. This happens once, and again when Foster Care needs a new one.');
		const result = spawnSync('npm ci --no-audit', { cwd: directory, shell: true, stdio: ['ignore', 'ignore', 'inherit'] });
		if (result.status !== 0) {
			throw new Problem('The packages could not be installed, so check your internet connection and try again.');
		}
	}

	const { loadLocalEnvironment } = await import('./environment.ts');
	const { completeSettingsFile, createPrivateFiles } = await import('./private-files.ts');
	const database = await import('./local-database.ts');
	const { TestSignInProvider } = await import('../tests/support/sign-in-provider.ts');
	const { readConfiguration } = await import('../src/lib/server/platform/configuration.ts');
	const { loadSettings } = await import('../src/lib/server/platform/settings.ts');

	createPrivateFiles();
	await completeSettingsFile(() => askFor("What is your rescue's name?", 80), Intl.DateTimeFormat().resolvedOptions().timeZone);

	const provider = new TestSignInProvider(`${address}/sign-in/callback`);
	provider.subject = 'made-up-foster';
	await provider.start(providerPort);
	cleanup.push(() => provider.stop());

	// These win over the private files, so real sign-in values are neither used nor changed.
	const secretFile = join(directory, '.local/try-client-secret');
	mkdirSync(join(directory, '.local'), { recursive: true });
	writeFileSync(secretFile, provider.clientSecret, { mode: 0o600 });
	process.env.ORIGIN = address;
	process.env.OIDC_ISSUER = provider.issuer;
	process.env.OIDC_CLIENT_ID = provider.clientId;
	process.env.OIDC_CLIENT_SECRET_FILE = secretFile;
	loadLocalEnvironment();

	const { isRunning } = await import('./postgres.ts');
	const databasePort = Number(process.env.DATABASE_PORT);
	if ((await inUse(databasePort)) && !(await isRunning(database.directory))) {
		throw new Problem(`Another program is using port ${databasePort}, which the database needs, so close it and try again.`);
	}

	// Before anything opens or updates the database, so every start can be undone.
	if (await database.saveLocalCopy()) say('Saved a copy of your animals and photos.');
	say('Starting the database...');
	cleanup.push(() => database.stop());
	await database.start();
	const configuration = readConfiguration(process.env);
	loadSettings(configuration.settingsFile);
	await findOrAddFoster(configuration.database, { issuer: provider.issuer, subject: provider.subject }, database.renamePerson);

	say('Starting Foster Care...');
	const { createLogger, createServer } = await import('vite');
	const { withoutQueries } = await import('./private-logger.ts');
	const server = await createServer({ customLogger: withoutQueries(createLogger('warn')) });
	cleanup.push(() => server.close());
	await server.listen();
	// The application itself starts with the first request.
	const health = await fetch(`${address}/health`);
	if (!health.ok) throw new Error('The health check failed.');
}

/** Answers go only into the private files and the local database. */
async function askFor(question: string, most: number): Promise<string> {
	const { ask } = await import('./prompt.ts');
	for (;;) {
		const [answer = ''] = await ask([`\n${question} `]);
		const name = answer.replace(/\s+/g, ' ');
		if (name && name.length <= most) return name;
		say(`Type a name of up to ${most} characters, then press Enter.`);
	}
}

/** The first run asks for a name. Later runs find the same person. */
async function findOrAddFoster(
	configuration: import('../src/lib/server/platform/configuration.ts').DatabaseConfiguration,
	account: import('../src/lib/server/platform/sign-in-links.ts').Account,
	rename: (id: string, name: string) => Promise<void>
): Promise<void> {
	const { openDatabase } = await import('../src/lib/server/platform/database.ts');
	const { addPerson, giveRole, listPeople } = await import('../src/lib/server/platform/people.ts');
	const links = await import('../src/lib/server/platform/sign-in-links.ts');
	const operator = { kind: 'operator' } as const;
	// Earlier versions used this made-up name without asking.
	const placeholder = 'Sunny Example';
	const askName = () => askFor('What should Foster Care call you?', 60);
	const pool = openDatabase(configuration);
	try {
		const linked = await links.findLinkedPerson(pool, account);
		const people = await listPeople(pool);
		if (linked) {
			if (people.find((person) => person.id === linked.id)?.name === placeholder) await rename(linked.id, await askName());
			return;
		}
		const name = await askName();
		// Someone may be left from a run that was interrupted.
		const waiting = people.find((person) => person.name === name && !person.signInLinked);
		const id = waiting?.id ?? (await addPerson(pool, { name }, operator));
		await giveRole(pool, id, 'foster', operator);
		await links.linkSignIn(pool, await links.rememberUnlinkedAccount(pool, account), id, operator);
	} finally {
		await pool.end();
	}
}

function openBrowser(): void {
	if (process.argv.includes('--no-browser')) return;
	const [program, args] =
		process.platform === 'win32'
			? ['explorer.exe', [address]]
			: [process.platform === 'darwin' ? 'open' : 'xdg-open', [address]];
	spawn(program, args, { stdio: 'ignore', detached: true })
		.on('error', () => say(`The browser didn't open, so go to ${address} yourself.`))
		.unref();
}

/** One plain sentence: what is wrong and what to do. */
async function explain(error: unknown): Promise<string> {
	if (error instanceof Problem) return error.message;
	if (error instanceof Error && error.name === 'ConfigurationError') {
		const { privateDirectory } = await import('./environment.ts');
		const problems = error.message.replace(/\.$/gm, '').replaceAll('\n', '; ');
		return `The private files need a correction (${problems}), so fix it in ${privateDirectory} and try again.`;
	}
	if (error instanceof Error && ['CommandError', 'MigrationError'].includes(error.name)) return error.message;
	const { describeError } = await import('../src/lib/server/platform/log.ts');
	mkdirSync(join(directory, '.local'), { recursive: true });
	const details = join(directory, '.local/try-problem.log');
	writeFileSync(details, JSON.stringify(describeError(error), null, 2));
	return `Something unexpected went wrong, so try again, and if it happens twice, share this file: ${details}`;
}

async function stopAndSay(): Promise<void> {
	if (!stopping) say('\nStopping...');
	// The application reports losing the database, which is expected now.
	console.error = () => {};
	await stopAll();
	say('Everything is stopped.');
	process.exit();
}

// Closing the window also asks the program to stop.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK'] as const) process.on(signal, stopAndSay);

// The steps inside explain themselves to people running them one by one. Here that
// is only noise. Warnings and errors use console.error and are still shown.
console.log = () => {};

try {
	await start();
	if (!stopping) {
		say(`\nFoster Care is ready at ${address}`);
		say('Select "Sign in" to enter. Everything you add is kept on this computer.');
		say('Press Ctrl+C here to stop everything.');
		openBrowser();
	}
} catch (error) {
	if (!stopping) {
		process.exitCode = 1;
		console.error(`\n${await explain(error)}`);
		await stopAll();
		process.exit();
	}
}
