import { type ChildProcess, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test as base, expect } from '@playwright/test';
import type { ClientConfig, Pool } from 'pg';
import { connection, startCluster, stopCluster } from '../../scripts/postgres.ts';
import { openDatabase } from '../../src/lib/server/platform/database.ts';
import type { TestAssistant } from '../support/intake-assistant.ts';
import { TestSignInProvider } from '../support/sign-in-provider.ts';
import { createTestDatabase, freePort, removeTestCluster, startTestCluster } from '../support/temporary-cluster.ts';

const root = resolve(import.meta.dirname, '../..');

/** The production build, running with its own database and sign-in provider. */
export interface TestApplication {
	origin: string;
	provider: TestSignInProvider;
	environment: Record<string, string>;
	pool: Pool;
	/** The migration account's connection. */
	migration: ClientConfig;
	/** The database administrator's connection, for clearing data between tests. */
	administrator: ClientConfig;
	/** Everything the application has written to its log. */
	log(): string;
	/** Runs an operator command, typing the given answers. */
	command(name: string, answers: string[]): Promise<{ code: number | null; output: string }>;
	stopDatabase(): Promise<void>;
	startDatabase(): Promise<void>;
}

let tests = 0;

export const test = base.extend<object, { app: TestApplication }>({
	// Each test needs its own address, or together they reach the sign-in limit.
	extraHTTPHeaders: async ({}, use) => {
		tests += 1;
		await use({ 'X-Test-Address': `test-${tests}` });
	},
	app: [
		async ({}, use, { parallelIndex }) => {
			if (!existsSync(join(root, 'build/index.js'))) throw new Error('Build the application first: npm run build');
			const cluster = await startTestCluster(`browser-${parallelIndex}`);
			const port = await freePort();
			const origin = `http://localhost:${port}`;
			const provider = new TestSignInProvider(`${origin}/sign-in/callback`);
			let pool: Pool | undefined;
			let server: ChildProcess | undefined;
			try {
				await provider.start();
				const { app, migration, name } = await createTestDatabase(cluster, { migrated: true });
				pool = openDatabase(app);
				const files = join(cluster.directory, 'private');
				mkdirSync(files);
				writeFileSync(join(files, 'password'), cluster.appPassword);
				writeFileSync(join(files, 'secret'), provider.clientSecret);
				copyFileSync(join(root, 'config/settings.example.yaml'), join(files, 'settings.yaml'));
				const environment: Record<string, string> = {
					...(process.env as Record<string, string>),
					HOST: 'localhost',
					PORT: String(port),
					ORIGIN: origin,
					ADDRESS_HEADER: 'X-Test-Address',
					DATABASE_HOST: '127.0.0.1',
					DATABASE_PORT: String(cluster.port),
					DATABASE_NAME: name,
					DATABASE_APP_USER: app.user,
					DATABASE_APP_PASSWORD_FILE: join(files, 'password'),
					OIDC_ISSUER: provider.issuer,
					OIDC_CLIENT_ID: provider.clientId,
					OIDC_CLIENT_SECRET_FILE: join(files, 'secret'),
					SETTINGS_FILE: join(files, 'settings.yaml'),
					PHOTO_DIRECTORY: join(files, 'photos'),
					BODY_SIZE_LIMIT: '26M'
				};
				let output = '';
				server = spawn(process.execPath, ['build'], { cwd: root, env: environment });
				server.stdout?.on('data', (chunk) => (output += chunk));
				server.stderr?.on('data', (chunk) => (output += chunk));
				await expect
					.poll(() => fetch(`${origin}/health`).then((r) => r.status, () => 0), { timeout: 15_000 })
					.toBe(200);
				await use({
					origin,
					provider,
					environment,
					pool,
					migration,
					administrator: connection(cluster, 'postgres', cluster.adminPassword, name),
					log: () => output,
					command: (command, answers) => runNode(['scripts/manage.ts', command], environment, answers),
					stopDatabase: () => stopCluster(cluster.directory, 'immediate'),
					startDatabase: () => startCluster(cluster)
				});
			} finally {
				server?.kill();
				await pool?.end();
				await provider.stop();
				await removeTestCluster(cluster.directory);
			}
		},
		{ scope: 'worker', timeout: 90_000 }
	],
	baseURL: async ({ app }, use) => use(app.origin)
});

export { expect };

/**
 * A second copy of the application that has an intake assistant. It uses the same database,
 * and a browser sends the same cookie to both, so sign in at the first one.
 */
export async function withAssistant(app: TestApplication, assistant: TestAssistant, work: (origin: string) => Promise<void>) {
	await assistant.start();
	const port = await freePort();
	const origin = `http://localhost:${port}`;
	const environment = { ...app.environment, PORT: String(port), ORIGIN: origin, INTAKE_ASSISTANT_URL: assistant.address, INTAKE_ASSISTANT_SECRET: assistant.secret };
	const server = spawn(process.execPath, ['build'], { cwd: root, env: environment, stdio: 'ignore' });
	try {
		await expect.poll(() => fetch(`${origin}/health`).then((r) => r.status, () => 0), { timeout: 15_000 }).toBe(200);
		await work(origin);
	} finally {
		server.kill();
		await assistant.stop();
	}
}

export function runNode(args: string[], environment: Record<string, string>, answers: string[] = []) {
	return new Promise<{ code: number | null; output: string }>((resolve) => {
		const child = spawn(process.execPath, args, { cwd: root, env: environment, timeout: 15_000 });
		let output = '';
		child.stdout.on('data', (chunk) => (output += chunk));
		child.stderr.on('data', (chunk) => (output += chunk));
		child.on('close', (code) => resolve({ code, output }));
		child.stdin.end(answers.map((answer) => `${answer}\n`).join(''));
	});
}
