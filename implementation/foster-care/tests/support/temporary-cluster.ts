import { randomBytes } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve, sep } from 'node:path';
import { migrate, readMigrations } from '../../src/lib/server/platform/migrations.ts';
import {
	accounts,
	type Cluster,
	connection,
	createAccounts,
	createCluster,
	createDatabase,
	isRunning,
	startCluster,
	stopCluster,
	withClient
} from '../../scripts/postgres.ts';

const root = resolve(import.meta.dirname, '../..');
export const migrationsDirectory = join(root, 'migrations');

export interface TestCluster extends Cluster {
	appPassword: string;
	migrationPassword: string;
}

/** Starts a PostgreSQL that belongs only to this test run. Development data is never touched. */
export async function startTestCluster(name: string): Promise<TestCluster> {
	const directory = join(root, '.local/tests', name);
	// Left behind only if an earlier run was interrupted.
	await removeTestCluster(directory);
	const secret = () => randomBytes(18).toString('base64url');
	const cluster = {
		directory,
		port: await freePort(),
		adminPassword: secret(),
		appPassword: secret(),
		migrationPassword: secret()
	};
	await createCluster(cluster);
	await startCluster(cluster);
	await createAccounts(cluster, { app: cluster.appPassword, migration: cluster.migrationPassword });
	return cluster;
}

export async function removeTestCluster(directory: string): Promise<void> {
	// Real records are kept nearby, so nothing outside the tests' own folder is ever removed.
	if (!resolve(directory).startsWith(join(root, '.local/tests') + sep)) throw new Error('This is not a test database.');
	if (!existsSync(directory)) return;
	if (await isRunning(directory)) await stopCluster(directory, 'immediate');
	rmSync(directory, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}

/** Creates a new database, applying the real migrations with the migration account. */
export async function createTestDatabase(cluster: TestCluster, options: { migrated: boolean }) {
	const name = `test_${randomBytes(6).toString('hex')}`;
	await createDatabase(cluster, name);
	const app = connection(cluster, accounts.app, cluster.appPassword, name);
	const migration = connection(cluster, accounts.migration, cluster.migrationPassword, name);
	if (options.migrated) await withClient(migration, (client) => migrate(client, readMigrations(migrationsDirectory)));
	return { name, app, migration };
}

export function freePort(): Promise<number> {
	return new Promise((resolve, reject) => {
		const server = createServer();
		server.on('error', reject);
		server.listen(0, '127.0.0.1', () => {
			const address = server.address();
			server.close(() => (typeof address === 'object' && address ? resolve(address.port) : reject(new Error('No port'))));
		});
	});
}
