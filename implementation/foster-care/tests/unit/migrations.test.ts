import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, inject, test } from 'vitest';
import { withClient } from '../../scripts/postgres.ts';
import { migrate, MigrationError, onlyAdds, readMigrations } from '../../src/lib/server/platform/migrations.ts';
import { createTestDatabase, migrationsDirectory } from '../support/temporary-cluster.ts';

let directory: string;
beforeEach(() => {
	directory = mkdtempSync(join(tmpdir(), 'foster-care-migrations-'));
	cpSync(migrationsDirectory, directory, { recursive: true });
});
afterEach(() => rmSync(directory, { recursive: true, force: true }));

const real = readMigrations(migrationsDirectory);
const names = real.map((migration) => migration.name);
const next = `${String(real.length + 1).padStart(4, '0')}_next.sql`;

test('builds an empty database, and does nothing the second time', async () => {
	const { migration } = await createTestDatabase(inject('cluster'), { migrated: false });
	expect(await withClient(migration, (client) => migrate(client, real))).toEqual(names);
	expect(await withClient(migration, (client) => migrate(client, real))).toEqual([]);
});

test('two runs at once apply each migration once', async () => {
	const { migration } = await createTestDatabase(inject('cluster'), { migrated: false });
	const run = () => withClient(migration, (client) => migrate(client, real));
	expect((await Promise.all([run(), run()])).flat()).toEqual(names);
});

test('undoes a migration that fails partway', async () => {
	const { migration } = await createTestDatabase(inject('cluster'), { migrated: true });
	writeFileSync(join(directory, next), 'CREATE TABLE platform.partial (id int); SELECT 1 / 0;');
	await withClient(migration, async (client) => {
		await expect(migrate(client, readMigrations(directory))).rejects.toMatchObject({ code: '22012' });
		expect((await client.query(`SELECT to_regclass('platform.partial') AS found`)).rows[0].found).toBeNull();
	});
	writeFileSync(join(directory, next), 'CREATE TABLE platform.complete (id int);');
	expect(await withClient(migration, (client) => migrate(client, readMigrations(directory)))).toEqual([next]);
});

test('refuses changed, missing, or out-of-order migrations', async () => {
	const { migration } = await createTestDatabase(inject('cluster'), { migrated: true });
	const changed = real.map((item, index) => (index === 0 ? { ...item, checksum: 'changed' } : item));
	await withClient(migration, async (client) => {
		await expect(migrate(client, changed)).rejects.toBeInstanceOf(MigrationError);
	});
	writeFileSync(join(directory, '0099_gap.sql'), 'SELECT 1;');
	expect(() => readMigrations(directory)).toThrow(MigrationError);
});

test('an earlier version still starts after a newer one, if the newer migrations only added something', async () => {
	const { migration } = await createTestDatabase(inject('cluster'), { migrated: true });
	const newer = (sql: string) => {
		writeFileSync(join(directory, next), sql);
		return readMigrations(directory);
	};
	await withClient(migration, async (client) => {
		await migrate(client, newer('CREATE TABLE platform.newer (id int);'));
		expect(await migrate(client, real)).toEqual([]);
		// Every migration this version knows must still be there, and unchanged.
		const changed = real.map((item, index) => (index === 1 ? { ...item, checksum: 'changed' } : item));
		await expect(migrate(client, changed)).rejects.toThrow(/was changed after it was applied/);
		await client.query('BEGIN');
		await client.query('DELETE FROM platform.schema_migration WHERE version = 2');
		await expect(migrate(client, real)).rejects.toThrow(/missing migration 2/);
		await client.query('ROLLBACK');
	});

	const { migration: other } = await createTestDatabase(inject('cluster'), { migrated: true });
	await withClient(other, async (client) => {
		await migrate(client, newer('ALTER TABLE platform.animal DROP COLUMN markings;'));
		await expect(migrate(client, real)).rejects.toThrow(/changes more than this version can work with/);
	});
});

test('knows which migrations only add', () => {
	// From here on, every migration must, because there is real data.
	expect(real.slice(7).filter((item) => !item.onlyAdds).map((item) => item.name)).toEqual([]);
	for (const sql of [
		'CREATE TABLE a.b (id int NOT NULL, c text CHECK (c <> \'\'));',
		'-- A comment; with DROP TABLE\nCREATE INDEX i ON a.b (id);',
		'ALTER TABLE a.b ADD COLUMN c text CHECK (char_length(c) <= 5),\n ADD COLUMN d int;',
		'GRANT UPDATE (c, d) ON a.b TO someone;'
	]) {
		expect(onlyAdds(sql), sql).toBe(true);
	}
	for (const sql of [
		'DROP TABLE a.b;',
		'ALTER TABLE a.b DROP COLUMN c;',
		'ALTER TABLE a.b ADD COLUMN c int, DROP COLUMN d;',
		'ALTER TABLE a.b ADD COLUMN c int NOT NULL;',
		'ALTER TABLE a.b ADD CHECK (c > 0);',
		'ALTER TABLE a.b RENAME TO c;',
		'CREATE UNIQUE INDEX i ON a.b (id);',
		'UPDATE a.b SET c = 1;',
		'CREATE TABLE a.c (id int); DELETE FROM a.b;'
	]) {
		expect(onlyAdds(sql), sql).toBe(false);
	}
});

test('gives the same checksum to Windows and Linux copies', () => {
	const file = join(directory, next);
	writeFileSync(file, 'SELECT 1;\nSELECT 2;\n');
	const linux = readMigrations(directory).at(-1)?.checksum;
	writeFileSync(file, 'SELECT 1;\r\nSELECT 2;\r\n');
	expect(readMigrations(directory).at(-1)?.checksum).toBe(linux);
});

test('the accounts have only the access they need', async () => {
	const { app, migration } = await createTestDatabase(inject('cluster'), { migrated: true });
	await withClient(app, async (client) => {
		const denied = { code: '42501' };
		await expect(client.query('CREATE TABLE platform.extra (id int)')).rejects.toMatchObject(denied);
		await expect(client.query('CREATE TABLE public.extra (id int)')).rejects.toMatchObject(denied);
		await expect(client.query('CREATE SCHEMA extra')).rejects.toMatchObject(denied);
		await expect(client.query('SELECT * FROM platform.schema_migration')).rejects.toMatchObject(denied);
		await expect(client.query('DELETE FROM platform.person')).rejects.toMatchObject(denied);
		await expect(client.query('UPDATE platform.sign_in_identity SET subject = $1', ['x'])).rejects.toMatchObject(denied);
		await expect(client.query('UPDATE platform.session SET person_id = person_id')).rejects.toMatchObject(denied);
	});
	for (const account of [app, migration]) {
		await withClient(account, async (client) => {
			const { rows } = await client.query(
				'SELECT rolsuper, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname = current_user'
			);
			expect(rows).toEqual([{ rolsuper: false, rolcreatedb: false, rolcreaterole: false }]);
		});
	}
});
