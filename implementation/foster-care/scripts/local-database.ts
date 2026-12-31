import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { migrate, readMigrations } from '../src/lib/server/platform/migrations.ts';
import { appDirectory, CommandError, privateDirectory } from './environment.ts';
import {
	accounts,
	type Cluster,
	clusterExists,
	connection,
	createAccounts,
	createCluster,
	createDatabase,
	isRunning,
	startCluster,
	stopCluster,
	withClient
} from './postgres.ts';

export const directory = join(appDirectory, '.local/database');

function password(name: 'admin' | 'migration' | 'app', create: boolean): string {
	const file = join(privateDirectory, 'secrets', `database_${name}_password`);
	if (!existsSync(file)) throw new CommandError('Private files are missing. Run this first: npm run setup');
	const value = readFileSync(file, 'utf8').trim();
	if (value) return value;
	if (!create) {
		throw new CommandError(`The database exists but its password file ${file} is blank, so start over with: npm run db:reset`);
	}
	const generated = randomBytes(24).toString('base64url');
	writeFileSync(file, generated, { mode: 0o600 });
	return generated;
}

function readPasswords() {
	const create = !clusterExists(directory);
	return { admin: password('admin', create), migration: password('migration', create), app: password('app', create) };
}

function cluster(adminPassword: string): Cluster {
	return { directory, port: Number(process.env.DATABASE_PORT), adminPassword };
}

export async function applyMigrations(passwords = readPasswords()): Promise<void> {
	const options = connection(cluster(passwords.admin), accounts.migration, passwords.migration);
	const applied = await withClient(options, (client) => migrate(client, readMigrations('migrations')));
	console.log(applied.length ? `Applied ${applied.join(', ')}` : 'The database is up to date.');
}

export async function start(): Promise<void> {
	const passwords = readPasswords();
	const local = cluster(passwords.admin);
	if (!clusterExists(directory)) {
		console.log('Creating a local database. This happens once.');
		await createCluster(local);
	}
	if (!(await isRunning(directory))) {
		await startCluster(local).catch(() => {
			throw new CommandError(
				`PostgreSQL did not start. Port ${local.port} may be in use. See ${join(directory, 'postgres.log')}`
			);
		});
	}
	await createAccounts(local, passwords);
	await createDatabase(local);
	await applyMigrations(passwords);
	console.log(`PostgreSQL is running on 127.0.0.1:${local.port}. Stop it with: npm run db:stop`);
}

export async function stop(): Promise<void> {
	if (!(await isRunning(directory))) return console.log('PostgreSQL is not running.');
	await stopCluster(directory);
	console.log('PostgreSQL is stopped.');
}
