import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip, createGzip } from 'node:zlib';
import type { Client } from 'pg';
import { CommandError } from './environment.ts';

/**
 * One file that holds a whole record: people, animals, photos, history, and settings.
 * It moves a foster's record from one computer to a server. Each line is JSON: a
 * description, the table rows, the photo files, and last the totals that prove
 * nothing is missing.
 */
interface Table {
	name: string;
	columns: string[];
}
interface Description {
	format: 1;
	/** The first sign-in on the server is linked to this person. */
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
const photoName = /^(originals\/[0-9a-f-]{36}|display\/[0-9a-f-]{36}-(small|medium|large)\.webp)$/;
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

async function* readLines(file: string): AsyncGenerator<Line> {
	const unpacked = createGunzip();
	const source = createReadStream(file).on('error', (problem) => unpacked.destroy(problem));
	let pieces: Buffer[] = [];
	for await (const chunk of source.pipe(unpacked) as AsyncIterable<Buffer>) {
		let start = 0;
		for (let end = chunk.indexOf(10); end >= 0; end = chunk.indexOf(10, start)) {
			yield JSON.parse(Buffer.concat([...pieces, chunk.subarray(start, end)]).toString('utf8'));
			pieces = [];
			start = end + 1;
		}
		pieces.push(chunk.subarray(start));
	}
}

/** True when nobody has used this database yet. */
export async function isEmpty(client: Client): Promise<boolean> {
	const { rows } = await client.query(
		`SELECT NOT EXISTS (SELECT FROM platform.person) AND NOT EXISTS (SELECT FROM platform.animal)
			AND NOT EXISTS (SELECT FROM platform.document) AS empty`
	);
	return rows[0].empty;
}

/**
 * Puts the record into an empty database. Everything is compared with the totals in
 * the file before it is kept. If anything is different, the database stays empty.
 */
export async function importRecordFile(
	file: string,
	client: Client,
	to: { photoDirectory: string; settingsFile: string }
): Promise<{ totals: Totals; photos: number }> {
	await client.query(`BEGIN; SET LOCAL TimeZone = 'UTC'`);
	try {
		await client.query('LOCK TABLE platform.person, platform.animal, platform.document');
		if (!(await isEmpty(client))) throw new CommandError('The database is not empty, so nothing was imported.');
		const known = new Map((await readTables(client)).map((table) => [table.name, table]));
		let description: Description | undefined;
		let end: { totals: Totals; photos: number } | undefined;
		let expected: Map<string, string> | undefined;
		const saved = new Set<string>();
		for (const folder of ['originals', 'display']) mkdirSync(join(to.photoDirectory, folder), { recursive: true });

		try {
			for await (const line of readLines(file)) {
				if ('description' in line) {
					description = line.description;
					const unknown = description.tables.some(
						({ name, columns }) => !columns.every((column) => known.get(name)?.columns.includes(column))
					);
					if (description.format !== 1 || unknown) throw new CommandError('The file is from a newer version of Foster Care.');
				} else if ('row' in line) {
					const table = description?.tables.find(({ name }) => name === line.table);
					if (!table) throw new CommandError('The file is damaged.');
					const columns = table.columns.map((column) => client.escapeIdentifier(column)).join(', ');
					await client.query(
						`INSERT INTO ${table.name} (${columns}) OVERRIDING SYSTEM VALUE
						 SELECT ${columns} FROM jsonb_populate_record(NULL::${table.name}, $1::jsonb)`,
						[line.row]
					);
				} else if ('photo' in line) {
					expected ??= await photoFiles(client);
					const contents = Buffer.from(line.data, 'base64');
					if (!photoName.test(line.photo) || sha256(contents) !== expected.get(line.photo)) {
						throw new CommandError('A photo in the file is damaged.');
					}
					const path = join(to.photoDirectory, line.photo);
					writeFileSync(`${path}.unfinished`, contents, { mode: 0o600, flush: true });
					renameSync(`${path}.unfinished`, path);
					saved.add(line.photo);
				} else {
					end = line;
				}
			}
		} catch (problem) {
			// The end of the file is missing, or it is not a file from "npm run move".
			if (problem instanceof SyntaxError || (problem instanceof Error && 'code' in problem && String(problem.code).startsWith('Z_'))) {
				throw new CommandError('The file is incomplete or damaged. Copy it again.');
			}
			throw problem;
		}
		if (!description || !end) throw new CommandError('The file is incomplete or damaged. Copy it again.');

		for (const table of description.tables) {
			const [found, stated] = [total(await readRows(client, table)), end.totals[table.name]];
			if (found.rows !== stated?.rows || found.fingerprint !== stated.fingerprint) {
				throw new CommandError(`${table.name} does not match the file.`);
			}
		}
		const listed = await photoFiles(client);
		if (saved.size !== listed.size || saved.size !== end.photos) throw new CommandError('Some photos are missing from the file.');

		// New history must be numbered after the history that was moved.
		const { rows: numbered } = await client.query(
			`SELECT attrelid::regclass::text AS name, attname::text AS column FROM pg_attribute
			 WHERE attidentity <> '' AND attrelid::regclass::text = ANY($1)`,
			[description.tables.map(({ name }) => name)]
		);
		for (const { name, column } of numbered) {
			const id = client.escapeIdentifier(column);
			await client.query(`SELECT setval(pg_get_serial_sequence($1, $2), max(${id})) FROM ${name} HAVING count(*) > 0`, [name, column]);
		}
		await client.query('INSERT INTO platform.first_sign_in (person_id) VALUES ($1)', [description.person]);
		await client.query(
			`INSERT INTO platform.change_event (actor_kind, entity, entity_id, action, after)
			 VALUES ('operator', 'record', 'foster-care', 'moved to this server', $1)`,
			[JSON.stringify({ rows: Object.fromEntries(Object.entries(end.totals).map(([name, { rows }]) => [name, rows])), photos: end.photos })]
		);
		writeSettings(to.settingsFile, description.settings);
		await client.query('COMMIT');
		return end;
	} catch (problem) {
		await client.query('ROLLBACK');
		throw problem;
	}
}

const automatic = '# Created automatically because there were no settings.\n';

/** Settings that let the application start before a record is moved. */
export const startingSettings = (timeZone: string) =>
	`${automatic}organization:\n  name: "Foster Care"\n  timeZone: ${JSON.stringify(timeZone)}\n\nsessions:\n  idleDays: 14\n  maximumDays: 90\n`;

/** Settings that a person has put in place are never replaced. */
export function writeSettings(file: string, contents: string): void {
	if (existsSync(file) && !readFileSync(file, 'utf8').startsWith(automatic)) return;
	rmSync(`${file}.unfinished`, { force: true });
	writeFileSync(`${file}.unfinished`, contents, { mode: 0o600 });
	renameSync(`${file}.unfinished`, file);
}
