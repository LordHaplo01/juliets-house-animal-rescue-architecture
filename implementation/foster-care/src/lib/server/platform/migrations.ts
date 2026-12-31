import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Client } from 'pg';

export interface Migration {
	version: number;
	name: string;
	sql: string;
	checksum: string;
}

export class MigrationError extends Error {
	override name = 'MigrationError';
}

/** Reads files named like 0001_people.sql. The numbers must start at 1 with no gaps. */
export function readMigrations(directory: string): Migration[] {
	const files = readdirSync(directory).filter((file) => file.endsWith('.sql')).sort();
	return files.map((file, index) => {
		const version = Number(/^(\d{4})_[a-z0-9_]+\.sql$/.exec(file)?.[1]);
		if (version !== index + 1) {
			throw new MigrationError(`${file} is out of order. Number ${index + 1} was expected, written with four digits.`);
		}
		// Windows and Linux copies of the same file must have the same checksum.
		const sql = readFileSync(join(directory, file), 'utf8').replaceAll('\r\n', '\n');
		return { version, name: file, sql, checksum: createHash('sha256').update(sql).digest('hex') };
	});
}

/** Applies new migrations in order, using the migration account. Returns the names applied. */
export async function migrate(client: Client, migrations: Migration[]): Promise<string[]> {
	const applied: string[] = [];
	// Only one migration run at a time.
	await client.query(`SELECT pg_advisory_lock(hashtext('foster-care-migrations'))`);
	try {
		await client.query(`CREATE SCHEMA IF NOT EXISTS platform`);
		await client.query(
			`CREATE TABLE IF NOT EXISTS platform.schema_migration (
				version integer PRIMARY KEY,
				name text NOT NULL,
				checksum text NOT NULL,
				applied_at timestamptz NOT NULL DEFAULT now()
			)`
		);
		const { rows } = await client.query(`SELECT version, name, checksum FROM platform.schema_migration ORDER BY version`);
		for (const row of rows) {
			const migration = migrations[row.version - 1];
			if (!migration) throw new MigrationError(`The database has ${row.name}, which this version does not.`);
			if (migration.checksum !== row.checksum) {
				throw new MigrationError(`${row.name} was changed after it was applied. Add a new migration instead.`);
			}
		}
		for (const migration of migrations.slice(rows.length)) {
			await client.query('BEGIN');
			try {
				await client.query(migration.sql);
				await client.query(`INSERT INTO platform.schema_migration (version, name, checksum) VALUES ($1, $2, $3)`, [
					migration.version,
					migration.name,
					migration.checksum
				]);
				await client.query('COMMIT');
			} catch (error) {
				await client.query('ROLLBACK');
				throw error;
			}
			applied.push(migration.name);
		}
	} finally {
		await client.query(`SELECT pg_advisory_unlock(hashtext('foster-care-migrations'))`);
	}
	return applied;
}
