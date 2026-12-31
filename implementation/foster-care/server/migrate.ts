import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { migrate, readMigrations } from '../src/lib/server/platform/migrations.ts';
import { loadSettings } from '../src/lib/server/platform/settings.ts';
import { CommandError, run } from '../scripts/environment.ts';
import { accounts, connection, createAccounts, createDatabase, databaseName, withClient } from '../scripts/postgres.ts';
import { importRecordFile, isEmpty, startingSettings, writeSettings } from '../scripts/record-file.ts';

/**
 * Runs once at each start, before the application: accounts, database, migrations, and
 * then the record from the foster's computer if the database is still empty.
 */
function need(name: string): string {
	const value = process.env[name]?.trim();
	if (!value) throw new CommandError(`${name} is blank.`);
	return value;
}
const password = (account: string) => readFileSync(join(need('SECRETS_DIRECTORY'), account, 'password'), 'utf8').trim();

await run(async () => {
	const server = { host: need('DATABASE_HOST'), port: Number(need('DATABASE_PORT')), adminPassword: password('admin') };
	const passwords = { app: password('app'), migration: password('migration') };
	const settingsFile = need('SETTINGS_FILE');

	await createAccounts(server, passwords);
	await createDatabase(server);
	await withClient(connection(server, 'postgres', server.adminPassword), async (client) => {
		const { rowCount } = await client.query('SELECT FROM pg_roles WHERE rolname = $1', [accounts.backup]);
		// It can read everything, for the nightly copy, and change nothing.
		await client.query(
			`${rowCount ? 'ALTER' : 'CREATE'} ROLE ${accounts.backup} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
			 PASSWORD ${client.escapeLiteral(password('backup'))}`
		);
		await client.query(`GRANT pg_read_all_data TO ${accounts.backup} WITH INHERIT TRUE`);
		await client.query(`GRANT CONNECT ON DATABASE ${client.escapeIdentifier(databaseName)} TO ${accounts.backup}`);
	});

	await withClient(connection(server, accounts.migration, passwords.migration), async (client) => {
		const applied = await migrate(client, readMigrations(resolve(import.meta.dirname, '../migrations')));
		console.log(applied.length ? `Applied ${applied.join(', ')}` : 'The database is up to date.');

		if (await isEmpty(client)) {
			const folder = need('MOVE_DIRECTORY');
			const files = existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith('.gz')) : [];
			if (files.length > 1) throw new CommandError('There is more than one .gz file in the move folder. Keep only the newest.');
			if (files[0]) {
				console.log('Importing the record. The database is empty.');
				const { totals, photos } = await importRecordFile(join(folder, files[0]), client, {
					photoDirectory: need('PHOTO_DIRECTORY'),
					settingsFile
				});
				console.log(`Imported ${totals['platform.animal']?.rows ?? 0} animals and ${photos} photo files. Everything matches the file.`);
			} else {
				console.log('The database is empty and there is no file in the move folder. Copy it there and deploy again to import it.');
			}
		}
	});
	if (!existsSync(settingsFile)) writeSettings(settingsFile, startingSettings(process.env.TZ || 'Etc/UTC'));
	loadSettings(settingsFile);
});
