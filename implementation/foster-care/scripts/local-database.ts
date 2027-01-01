import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Client } from 'pg';
import { migrate, readMigrations } from '../src/lib/server/platform/migrations.ts';
import { saveCopy } from './backup.ts';
import { CommandError, privateDirectory } from './environment.ts';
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

/** A foster's real records. They are outside this repository, so nothing done to the code can remove them. */
export const directory = join(privateDirectory, 'data/database');
export const photoDirectory = join(privateDirectory, 'data/photos');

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

export const exists = () => clusterExists(directory);

/** Runs work with the migration account, which owns every table. */
export async function asOwner<T>(work: (client: Client) => Promise<T>): Promise<T> {
	const passwords = readPasswords();
	return withClient(connection(cluster(passwords.admin), accounts.migration, passwords.migration), work);
}

export const clusterIsRunning = () => isRunning(directory);

/** Saves a dated copy outside this repository and keeps the last ten. Stops PostgreSQL first if it was left running. */
export async function saveLocalCopy(): Promise<string | undefined> {
	if (!clusterExists(directory)) return undefined;
	if (await isRunning(directory)) await stopCluster(directory);
	return saveCopy({ database: directory, photos: photoDirectory }, join(privateDirectory, 'backups'));
}

/** The application account can't change a name, so this uses the migration account. */
export async function renamePerson(id: string, name: string): Promise<void> {
	await asOwner((client) =>
		client.query(
			`WITH earlier AS (SELECT name FROM platform.person WHERE id = $1),
				renamed AS (UPDATE platform.person SET name = $2 WHERE id = $1 RETURNING id)
			 INSERT INTO platform.change_event (actor_kind, entity, entity_id, action, before, after)
			 SELECT 'operator', 'person', renamed.id::text, 'renamed', jsonb_build_object('name', earlier.name), jsonb_build_object('name', $2::text)
			 FROM renamed, earlier`,
			[id, name]
		)
	);
}

/** Empties every table that belongs to an animal. Only the local administrator account can do this. */
export async function clearAnimals(): Promise<void> {
	const passwords = readPasswords();
	await withClient(connection(cluster(passwords.admin), 'postgres', passwords.admin), (client) => clearAnimalTables(client));
}

export async function clearAnimalTables(client: Client): Promise<void> {
	await client.query(`BEGIN;
		TRUNCATE foster_care.intake_animal, foster_care.intake_report, foster_care.foster_profile, foster_care.photo_framing, foster_care.update_photo, foster_care.metric_entry,
			foster_care.issue_update, foster_care.health_issue, foster_care.care_update, foster_care.foster_assignment, foster_care.litter,
			platform.document_version, platform.document, platform.animal;
		DELETE FROM platform.change_event WHERE entity IN ('animal', 'litter', 'photo', 'update', 'issue', 'intake', 'made-up animals');
		COMMIT;`);
}
