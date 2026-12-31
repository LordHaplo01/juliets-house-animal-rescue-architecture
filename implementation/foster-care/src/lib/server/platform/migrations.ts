import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Client } from 'pg';

export interface Migration {
	version: number;
	name: string;
	sql: string;
	checksum: string;
	/** An earlier version of the application still works after this. */
	onlyAdds: boolean;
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
		return { version, name: file, sql, checksum: createHash('sha256').update(sql).digest('hex'), onlyAdds: onlyAdds(sql) };
	});
}

/**
 * True if every statement creates something new, gives access, or adds a column that can
 * be left blank. Anything else counts as a change, so a mistake here is on the safe side.
 */
export function onlyAdds(sql: string): boolean {
	const statements = sql
		.replace(/--.*$/gm, '')
		.split(';')
		.map((statement) => statement.trim().replace(/\s+/g, ' '))
		.filter(Boolean);
	return statements.every((statement) => {
		if (/^(CREATE (TABLE|INDEX|SCHEMA)|GRANT) /i.test(statement)) return true;
		const parts = /^ALTER TABLE [\w.]+ (.+)$/i.exec(statement)?.[1];
		return parts !== undefined && topLevelParts(parts).every((part) => /^ADD COLUMN /i.test(part) && !/\bNOT NULL\b/i.test(part));
	});
}

/** Splits at commas that are not inside parentheses. */
function topLevelParts(text: string): string[] {
	const parts = [''];
	let depth = 0;
	for (const character of text) {
		if (character === '(') depth++;
		if (character === ')') depth--;
		if (character === ',' && depth === 0) parts.push('');
		else parts[parts.length - 1] += character;
	}
	return parts.map((part) => part.trim());
}

/**
 * Applies new migrations in order, using the migration account. Returns the names applied.
 *
 * A database that a newer version has already updated is accepted only if every migration
 * known here is present and unchanged, and every newer one only added something. That is
 * what makes it possible to go back to an earlier version.
 */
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
		// Recorded when a migration is applied, because an earlier version can't read a newer file.
		await client.query(`ALTER TABLE platform.schema_migration ADD COLUMN IF NOT EXISTS only_adds boolean NOT NULL DEFAULT false`);
		const { rows } = await client.query(
			`SELECT version, name, checksum, only_adds AS "onlyAdds" FROM platform.schema_migration ORDER BY version`
		);
		for (const [index, row] of rows.entries()) {
			if (row.version !== index + 1) throw new MigrationError(`The database is missing migration ${index + 1}.`);
			const migration = migrations[index];
			if (!migration) {
				if (row.onlyAdds) continue;
				throw new MigrationError(`The database has ${row.name}, which changes more than this version can work with.`);
			}
			if (migration.checksum !== row.checksum) {
				throw new MigrationError(`${row.name} was changed after it was applied. Add a new migration instead.`);
			}
		}
		for (const migration of migrations.slice(rows.length)) {
			await client.query('BEGIN');
			try {
				await client.query(migration.sql);
				await client.query(`INSERT INTO platform.schema_migration (version, name, checksum, only_adds) VALUES ($1, $2, $3, $4)`, [
					migration.version,
					migration.name,
					migration.checksum,
					migration.onlyAdds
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
