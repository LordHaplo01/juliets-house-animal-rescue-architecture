import pg, { type Pool, type PoolClient } from 'pg';
import type { DatabaseConfiguration } from './configuration.ts';
import { describeError, log } from './log.ts';

export function openDatabase(configuration: DatabaseConfiguration): Pool {
	const pool = new pg.Pool({
		...configuration,
		max: 10,
		connectionTimeoutMillis: 5_000,
		idleTimeoutMillis: 30_000,
		statement_timeout: 15_000,
		application_name: 'foster-care'
	});
	// Without this, losing an idle connection would stop the application.
	pool.on('error', (error) => log('error', 'database_connection_lost', describeError(error)));
	return pool;
}

/** A connection inside a transaction. Changes and their history are saved together. */
export type Transaction = PoolClient & { readonly inTransaction: true };

export async function transaction<T>(pool: Pool, work: (tx: Transaction) => Promise<T>): Promise<T> {
	const client = await pool.connect();
	let broken = false;
	try {
		await client.query('BEGIN');
		const result = await work(client as Transaction);
		await client.query('COMMIT');
		return result;
	} catch (error) {
		await client.query('ROLLBACK').catch(() => (broken = true));
		throw error;
	} finally {
		client.release(broken);
	}
}

const connectionProblems = new Set(['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ETIMEDOUT', 'EPIPE']);

/** True when the database can't be reached, rather than having refused a request. */
export function isDatabaseUnavailable(error: unknown): boolean {
	if (!(error instanceof Error)) return false;
	const code = 'code' in error ? String(error.code) : '';
	return (
		connectionProblems.has(code) ||
		// Class 08 is a connection problem, 57P is a shutdown, and 53300 is too many connections.
		/^(08|57P)/.test(code) ||
		code === '53300' ||
		/^(Connection terminated|timeout expired|timeout exceeded when trying to connect)/.test(error.message)
	);
}
