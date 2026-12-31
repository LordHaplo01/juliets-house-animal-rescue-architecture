import { type ChildProcess, spawn } from 'node:child_process';
import { resolve } from 'node:path';
import type { Pool } from 'pg';
import { z } from 'zod';
import { transaction } from './database.ts';
import type { DocumentStore } from './documents.ts';
import { describeError, log } from './log.ts';

const versionsSchema = z
	.array(
		z.strictObject({
			size: z.enum(['small', 'medium', 'large']),
			width: z.int().positive(),
			height: z.int().positive(),
			checksum: z.string().regex(/^[0-9a-f]{64}$/)
		})
	)
	.length(3);

/** Beside the application, because it runs as a separate program. */
export const preparationProgram = () => resolve('workers/prepare-photo.ts');

/**
 * Makes the display versions of saved photos, one at a time. The database is the
 * list of what is waiting, so nothing is forgotten after a restart.
 */
export class PhotoPreparation {
	readonly #database: Pool;
	readonly #documents: DocumentStore;
	readonly #maximumPixels: number;
	readonly #timeLimit: number;
	#work: Promise<void> | undefined;
	#again = false;
	#stopped = false;
	#child: ChildProcess | undefined;

	constructor(database: Pool, documents: DocumentStore, maximumMegapixels: number, timeLimit = 60_000) {
		this.#database = database;
		this.#documents = documents;
		this.#maximumPixels = maximumMegapixels * 1_000_000;
		this.#timeLimit = timeLimit;
	}

	/** Starts on whatever is waiting. Returns when nothing is left. Nobody has to wait for it. */
	wake(): Promise<void> {
		this.#again = true;
		return (this.#work ??= this.#run().finally(() => (this.#work = undefined)));
	}

	async stop(): Promise<void> {
		this.#stopped = true;
		this.#child?.kill('SIGKILL');
		await this.#work;
	}

	async #run(): Promise<void> {
		try {
			while (this.#again && !this.#stopped) {
				this.#again = false;
				for (;;) {
					const { rows } = await this.#database.query(
						`SELECT id FROM platform.document WHERE processing_state = 'waiting' ORDER BY uploaded_at LIMIT 1`
					);
					if (!rows[0] || this.#stopped) break;
					await this.#prepare(rows[0].id);
				}
			}
		} catch (problem) {
			// The photo is still waiting and is picked up the next time.
			log('error', 'photo_preparation_paused', describeError(problem));
		}
	}

	async #prepare(document: string): Promise<void> {
		const started = Date.now();
		const { code, output } = await this.#runProgram(document);
		// Stopping the application is not the photo's fault.
		if (this.#stopped) return;
		const versions = code === 0 ? versionsSchema.safeParse(parse(output)).data : undefined;
		await transaction(this.#database, async (tx) => {
			for (const version of versions ?? []) {
				await tx.query(
					`INSERT INTO platform.document_version (document_id, size, width, height, checksum)
					 VALUES ($1, $2, $3, $4, $5)`,
					[document, version.size, version.width, version.height, version.checksum]
				);
			}
			await tx.query(`UPDATE platform.document SET processing_state = $2 WHERE id = $1`, [
				document,
				versions ? 'ready' : 'failed'
			]);
		});
		const details = { document, milliseconds: Date.now() - started };
		if (versions) log('info', 'photo_prepared', details);
		else log('warn', 'photo_not_prepared', { ...details, code: code ?? 'stopped' });
	}

	#runProgram(document: string): Promise<{ code: number | null; output: string }> {
		const { original, target } = this.#documents.preparationPaths(document);
		return new Promise((done) => {
			const child = spawn(
				process.execPath,
				['--max-old-space-size=256', preparationProgram(), original, target, String(this.#maximumPixels)],
				{
					// Only what Windows needs to start a program. No passwords, paths to secrets, or addresses.
					env: process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {},
					stdio: ['ignore', 'pipe', 'ignore'],
					timeout: this.#timeLimit,
					killSignal: 'SIGKILL',
					windowsHide: true
				}
			);
			this.#child = child;
			let output = '';
			child.stdout.on('data', (chunk) => (output = (output + chunk).slice(0, 10_000)));
			child.on('error', () => done({ code: null, output: '' }));
			child.on('close', (code) => done({ code, output }));
		});
	}
}

function parse(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}
