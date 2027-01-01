import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import type { ClientConfig } from 'pg';
import { startCluster, stopCluster, withClient } from '../../scripts/postgres.ts';
import { migrate, readMigrations } from '../../src/lib/server/platform/migrations.ts';
import {
	createTestDatabase,
	freePort,
	migrationsDirectory,
	removeTestCluster,
	startTestCluster,
	type TestCluster
} from '../support/temporary-cluster.ts';

/** The server's start command, with the production build. It needs no browser, only the build. */
const root = resolve(import.meta.dirname, '../..');
const migrations = readMigrations(migrationsDirectory);

// These share one PostgreSQL, and one of them stops it.
test.describe.configure({ mode: 'serial' });

let cluster: TestCluster | undefined;
const running = new Set<ChildProcess>();

test.beforeAll(async () => {
	test.skip(test.info().project.name !== 'desktop', 'The screen size makes no difference');
	cluster = await startTestCluster(`start-${test.info().parallelIndex}`);
});
test.afterEach(async () => {
	for (const server of running) await stop(server);
});
test.afterAll(async () => {
	if (cluster) await removeTestCluster(cluster.directory);
});

async function stop(server: ChildProcess): Promise<number | null> {
	if (server.exitCode === null && server.signalCode === null) {
		const ended = once(server, 'exit');
		server.kill();
		await ended;
	}
	running.delete(server);
	return server.exitCode;
}

/** Runs the command as the server does: the client secret is given directly, and there is no administrator password. */
async function start({ host, port, user, password, database }: ClientConfig) {
	const files = join(cluster!.directory, 'start');
	mkdirSync(files, { recursive: true });
	writeFileSync(join(files, 'app'), cluster!.appPassword);
	writeFileSync(join(files, 'migration'), String(password));
	expect(user).toBe('platform_migration');
	const address = `http://localhost:${await freePort()}`;
	const server = spawn(process.execPath, ['server/start.ts'], {
		cwd: root,
		env: {
			...process.env,
			HOST: 'localhost',
			PORT: new URL(address).port,
			ORIGIN: address,
			DATABASE_HOST: host,
			DATABASE_PORT: String(port),
			DATABASE_NAME: database,
			DATABASE_APP_USER: 'foster_care_app',
			DATABASE_APP_PASSWORD_FILE: join(files, 'app'),
			DATABASE_MIGRATION_PASSWORD_FILE: join(files, 'migration'),
			OIDC_ISSUER: 'http://localhost:1/',
			OIDC_CLIENT_ID: 'client',
			OIDC_CLIENT_SECRET: 'made-up-secret',
			SETTINGS_FILE: join(root, 'config/settings.example.yaml'),
			PHOTO_DIRECTORY: join(files, 'photos'),
			BODY_SIZE_LIMIT: '26M'
		}
	});
	running.add(server);
	let output = '';
	server.stdout.on('data', (chunk) => (output += chunk));
	server.stderr.on('data', (chunk) => (output += chunk));
	return {
		server,
		output: () => output,
		/** The status of the first answer, or 0 while there is none. */
		answer: () => fetch(`${address}/health`).then((response) => response.status, () => 0)
	};
}

const applied = (migration: ClientConfig) =>
	withClient(migration, async (client) => (await client.query('SELECT name, applied_at FROM platform.schema_migration ORDER BY version')).rows);

test('applies waiting migrations before the application answers, and a second start changes nothing', async () => {
	const { migration } = await createTestDatabase(cluster!, { migrated: false });
	await withClient(migration, (client) => migrate(client, migrations.slice(0, -1)));

	const first = await start(migration);
	await expect.poll(first.answer, { timeout: 30_000, intervals: [50] }).not.toBe(0);
	const after = await applied(migration);
	expect(after.map((row) => row.name)).toEqual(migrations.map((item) => item.name));
	expect(await first.answer()).toBe(200);
	// The migration process logs first, and only then is the application loaded.
	expect(first.output()).toMatch(/"migrations_finished","applied":"[^"]+\.sql"[\s\S]*"event":"started"/);
	const code = await stop(first.server);
	// Windows has no signals, so a process there is simply ended.
	if (process.platform !== 'win32') expect(code, 'the signal reached the application').toBe(0);

	const second = await start(migration);
	await expect.poll(second.answer, { timeout: 30_000 }).toBe(200);
	expect(second.output()).toContain('"migrations_finished","applied":"none"');
	expect(await applied(migration)).toEqual(after);
	expect(second.output()).not.toContain('made-up-secret');
});

test('does not start the application after a failed migration', async () => {
	const { migration } = await createTestDatabase(cluster!, { migrated: true });
	await withClient(migration, (client) => client.query(`UPDATE platform.schema_migration SET checksum = 'changed' WHERE version = 1`));
	const { server, output, answer } = await start(migration);
	const [code] = await once(server, 'close');
	expect(code).toBe(1);
	expect(output()).toContain(`${migrations[0]?.name} was changed after it was applied`);
	expect(output()).toContain('"event":"not_started"');
	expect(output()).not.toContain('"event":"started"');
	expect(await answer()).toBe(0);
});

test('a wrong password fails at once, without waiting', async () => {
	const { migration } = await createTestDatabase(cluster!, { migrated: true });
	const { server, output } = await start({ ...migration, password: 'wrong-password' });
	const [code] = await once(server, 'close');
	expect(code).toBe(1);
	expect(output()).toContain('"errorCode":"28P01"');
	expect(output()).not.toContain('waiting_for_database');
	expect(output()).not.toContain('wrong-password');
});

test('waits for a database that comes up late', async () => {
	const { migration } = await createTestDatabase(cluster!, { migrated: false });
	await stopCluster(cluster!.directory);
	const { server, output, answer } = await start(migration);
	await expect.poll(output, { timeout: 30_000 }).toContain('waiting_for_database');
	expect(server.exitCode).toBeNull();
	expect(await answer()).toBe(0);
	await startCluster(cluster!);
	await expect.poll(answer, { timeout: 30_000 }).toBe(200);
	expect(await applied(migration)).toHaveLength(migrations.length);
});
