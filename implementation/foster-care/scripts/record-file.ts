import { createHash } from 'node:crypto';
import { createWriteStream, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import type { Client } from 'pg';
import { CommandError } from './environment.ts';

/**
 * One file that holds a whole record: people, animals, photos, history, and settings.
 * It was made to move a foster's record from one computer to a server. Nothing
 * imports it at present. Each line is JSON: a description, the table rows, the
 * photo files, and last the totals that prove nothing is missing.
 */
interface Table {
	name: string;
	columns: string[];
}
interface Description {
	format: 1;
	/** The first sign-in on the server should be linked to this person. */
	person: string;
	settings: string;
	tables: Table[];
}
type Totals = Record<string, { rows: number; fingerprint: string }>;
type Line = { description: Description } | { table: string; row: string } | { photo: string; data: string } | { totals: Totals; photos: number };

// Sign-ins and sessions belong to the computer they were made on.
const notMoved = new Set(
	['schema_migration', 'session', 'sign_in_identity', 'unlinked_sign_in', 'first_sign_in'].map((name) => `platform.${name}`)
);
const sha256 = (contents: string | Buffer) => createHash('sha256').update(contents).digest('hex');

/** Every table that is moved. A table comes after the ones it refers to. */
async function readTables(client: Client): Promise<Table[]> {
	const { rows } = await client.query(
		`SELECT c.oid::regclass::text AS name,
			ARRAY(SELECT attname::text FROM pg_attribute WHERE attrelid = c.oid AND attnum > 0 AND NOT attisdropped ORDER BY attnum) AS columns,
			ARRAY(SELECT confrelid::regclass::text FROM pg_constraint
				WHERE conrelid = c.oid AND contype = 'f' AND confrelid <> c.oid) AS needs
		 FROM pg_class c WHERE c.relkind = 'r' AND c.relnamespace IN ('platform'::regnamespace, 'foster_care'::regnamespace)
		 ORDER BY name`
	);
	const waiting = rows.filter((table) => !notMoved.has(table.name));
	const ordered: Table[] = [];
	while (waiting.length > 0) {
		const next = waiting.findIndex((table) => !waiting.some((other) => table.needs.includes(other.name)));
		if (next < 0) throw new Error('The tables refer to each other in a circle.');
		const [{ name, columns }] = waiting.splice(next, 1) as [Table];
		ordered.push({ name, columns });
	}
	return ordered;
}

/** One line of JSON for each row, with only the columns that were moved. */
async function readRows(client: Client, { name, columns }: Table): Promise<string[]> {
	const { rows } = await client.query({
		text: `SELECT (SELECT jsonb_object_agg(key, value) FROM jsonb_each(to_jsonb(t)) WHERE key = ANY($1))::text FROM ${name} t`,
		values: [columns],
		rowMode: 'array'
	});
	return rows.map(([row]) => row);
}

const total = (rows: string[]) => ({ rows: rows.length, fingerprint: sha256(rows.map(sha256).sort().join()) });

async function photoFiles(client: Client): Promise<Map<string, string>> {
	const { rows } = await client.query(
		`SELECT 'originals/' || id AS name, checksum FROM platform.document
		 UNION ALL SELECT 'display/' || document_id || '-' || size || '.webp', checksum FROM platform.document_version`
	);
	return new Map(rows.map((row) => [row.name, row.checksum]));
}

/** Writes the file. It appears under its real name only when it is complete. */
export async function writeRecordFile(
	target: string,
	client: Client,
	from: { photoDirectory: string; settings: string; person: string }
): Promise<{ totals: Totals; photos: number }> {
	await client.query(`BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET LOCAL TimeZone = 'UTC'`);
	try {
		const tables = await readTables(client);
		const photos = await photoFiles(client);
		const totals: Totals = {};
		async function* lines(): AsyncGenerator<Line> {
			yield { description: { format: 1, person: from.person, settings: from.settings, tables } };
			for (const table of tables) {
				const rows = await readRows(client, table);
				totals[table.name] = total(rows);
				for (const row of rows) yield { table: table.name, row };
			}
			for (const [photo, checksum] of photos) {
				const contents = readFileSync(join(from.photoDirectory, photo));
				if (sha256(contents) !== checksum) throw new CommandError('A photo file is damaged, so nothing was packed.');
				yield { photo, data: contents.toString('base64') };
			}
			yield { totals, photos: photos.size };
		}
		async function* text() {
			for await (const line of lines()) yield `${JSON.stringify(line)}\n`;
		}
		const unfinished = `${target}.unfinished`;
		await pipeline(Readable.from(text()), createGzip(), createWriteStream(unfinished, { mode: 0o600 }));
		renameSync(unfinished, target);
		return { totals, photos: photos.size };
	} finally {
		await client.query('ROLLBACK');
	}
}
