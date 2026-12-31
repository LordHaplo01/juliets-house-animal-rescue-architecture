import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { open, readdir, readFile, rename, rm, stat, statfs } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pool } from 'pg';
import type { Transaction } from './database.ts';
import { log } from './log.ts';

/**
 * The Document Service (ADR-005): checks, stores, and retrieves files. It has no
 * business rules. The capability that uses it decides who may see a file.
 */
export type Size = 'small' | 'medium' | 'large';
export type ProcessingState = 'waiting' | 'ready' | 'failed' | 'unsupported';

/** Why a file was not accepted. Nothing was stored. */
export class FileRefusedError extends Error {
	override name = 'FileRefusedError';
	readonly reason: 'empty' | 'too large' | 'wrong type' | 'storage full';

	constructor(reason: FileRefusedError['reason']) {
		super(reason);
		this.reason = reason;
	}
}

export interface StoredFile {
	id: string;
	type: string;
	byteSize: number;
	checksum: string;
}

const displayable = new Set(['image/jpeg', 'image/png', 'image/webp']);
const gigabyte = 1024 ** 3;
const id = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const ourFile = new RegExp(`^(${id})(?:-(?:small|medium|large)\\.webp)?$`);

export class DocumentStore {
	readonly #directory: string;
	readonly #maximumBytes: number;

	constructor(directory: string, maximumBytes: number) {
		this.#directory = directory;
		this.#maximumBytes = maximumBytes;
		for (const folder of ['incoming', 'originals', 'display']) mkdirSync(join(directory, folder), { recursive: true });
	}

	/**
	 * Writes a file to storage under a random name. The original is kept exactly as it
	 * arrived and may contain a location, so it is only ever read by photo preparation.
	 */
	async receive(contents: AsyncIterable<Uint8Array>): Promise<StoredFile> {
		const space = await statfs(this.#directory);
		const free = space.bavail * space.bsize;
		if (free < 5 * gigabyte) log('warn', 'photo_storage_low', { freeGigabytes: Math.floor(free / gigabyte) });
		if (free < gigabyte / 4) throw new FileRefusedError('storage full');

		const file = randomUUID();
		const incoming = join(this.#directory, 'incoming', file);
		const hash = createHash('sha256');
		let start = Buffer.alloc(0);
		let byteSize = 0;
		try {
			const handle = await open(incoming, 'wx', 0o600);
			try {
				for await (const chunk of contents) {
					byteSize += chunk.length;
					if (byteSize > this.#maximumBytes) throw new FileRefusedError('too large');
					if (start.length < 32) start = Buffer.concat([start, chunk.subarray(0, 32)]);
					hash.update(chunk);
					await handle.writeFile(chunk);
				}
				await handle.sync();
			} finally {
				await handle.close();
			}
			if (byteSize === 0) throw new FileRefusedError('empty');
			const type = recognize(start);
			if (!type) throw new FileRefusedError('wrong type');
			await rename(incoming, this.#original(file));
			return { id: file, type, byteSize, checksum: hash.digest('hex') };
		} catch (problem) {
			await rm(incoming, { force: true });
			if (problem instanceof Error && 'code' in problem && problem.code === 'ENOSPC') throw new FileRefusedError('storage full');
			throw problem;
		}
	}

	/** Removes a file that never got a database record. */
	async discard(file: StoredFile): Promise<void> {
		await rm(this.#original(file.id), { force: true });
	}

	readVersion(document: string, size: Size): Promise<Buffer> {
		return readFile(join(this.#directory, 'display', `${document}-${size}.webp`));
	}

	/** Where photo preparation reads the original and writes the copies people see. */
	preparationPaths(document: string) {
		return { original: this.#original(document), target: join(this.#directory, 'display', document) };
	}

	/**
	 * Reports files older than a day that have no database record. Photos are never
	 * deleted automatically. Only unfinished uploads are removed, and nobody saw those as saved.
	 */
	async checkFiles(pool: Pool, now = Date.now()): Promise<{ unrecorded: number }> {
		const old: string[] = [];
		for (const folder of ['incoming', 'originals', 'display']) {
			for (const name of await readdir(join(this.#directory, folder))) {
				const document = ourFile.exec(name)?.[1];
				const path = join(this.#directory, folder, name);
				if (!document || now - (await stat(path)).mtimeMs <= 86_400_000) continue;
				if (folder === 'incoming') await rm(path, { force: true });
				else old.push(document);
			}
		}
		const { rows } = await pool.query(`SELECT id FROM platform.document WHERE id = ANY($1)`, [old]);
		const recorded = new Set(rows.map((row) => row.id));
		const unrecorded = old.filter((document) => !recorded.has(document)).length;
		if (unrecorded > 0) log('warn', 'photo_files_without_record', { files: unrecorded });
		return { unrecorded };
	}

	#original(file: string): string {
		return join(this.#directory, 'originals', file);
	}
}

/** Recognizes a photo by its contents. A name or stated type can be wrong. */
export function recognize(start: Buffer): string | undefined {
	const text = (from: number, to: number) => start.toString('latin1', from, to);
	if (start[0] === 0xff && start[1] === 0xd8 && start[2] === 0xff) return 'image/jpeg';
	if (text(0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png';
	if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'image/webp';
	if (text(4, 8) === 'ftyp') {
		if (/^(heic|heix|heim|heis|hevc|hevx|hevm|hevs)$/.test(text(8, 12))) return 'image/heic';
		if (/^(mif1|msf1)$/.test(text(8, 12))) return 'image/heif';
	}
	return undefined;
}

/** Records a stored file. Called in the same transaction as whatever uses it. */
export async function recordDocument(tx: Transaction, file: StoredFile, uploadedBy: string): Promise<void> {
	await tx.query(
		`INSERT INTO platform.document (id, original_type, byte_size, checksum, processing_state, uploaded_by)
		 VALUES ($1, $2, $3, $4, $5, $6)`,
		[file.id, file.type, file.byteSize, file.checksum, displayable.has(file.type) ? 'waiting' : 'unsupported', uploadedBy]
	);
}

/** Tries again to prepare a photo that failed. */
export async function retryPreparation(pool: Pool, document: string): Promise<void> {
	await pool.query(
		`UPDATE platform.document SET processing_state = 'waiting' WHERE id = $1 AND processing_state = 'failed'`,
		[document]
	);
}
