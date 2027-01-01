import { fork } from 'node:child_process';
import { resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import pg from 'pg';
import { accounts } from '../scripts/postgres.ts';
import { ConfigurationError, readMigrationConfiguration } from '../src/lib/server/platform/configuration.ts';
import { isDatabaseUnavailable } from '../src/lib/server/platform/database.ts';
import { describeError, log } from '../src/lib/server/platform/log.ts';
import { migrate, MigrationError, readMigrations } from '../src/lib/server/platform/migrations.ts';

/**
 * Starts Foster Care on the server. A short-lived process waits for the database and
 * applies new migrations. Only if that succeeds is the application loaded, in this
 * process, so it receives the signal to shut down.
 *
 * The accounts, database, passwords, and folders must already exist.
 */
const waitSeconds = 60;

/** After a server restart, Docker does not wait for the database. */
async function connect(): Promise<pg.Client> {
	const configuration = readMigrationConfiguration(process.env, accounts.migration);
	const end = Date.now() + waitSeconds * 1000;
	for (let attempt = 1; ; attempt++) {
		const client = new pg.Client({ ...configuration, connectionTimeoutMillis: 5_000, application_name: 'foster-care-migrations' });
		// A lost connection also fails the statement that is running, which is reported below.
		client.on('error', () => {});
		try {
			await client.connect();
			return client;
		} catch (problem) {
			if (!isDatabaseUnavailable(problem) || Date.now() >= end) throw problem;
			if (attempt === 1) log('info', 'waiting_for_database');
			await pause(1_000);
		}
	}
}

async function applyMigrations(): Promise<void> {
	const client = await connect();
	try {
		const applied = await migrate(client, readMigrations(resolve(import.meta.dirname, '../migrations')));
		log('info', 'migrations_finished', { applied: applied.join(', ') || 'none' });
	} finally {
		await client.end();
	}
}

/** Passwords are never printed. Only these two kinds of error have messages written for an operator. */
function explain(problem: unknown): void {
	const descriptions =
		problem instanceof ConfigurationError ? problem.problems : problem instanceof MigrationError ? [problem.message] : [];
	for (const description of descriptions) log('error', 'migration_problem', { description });
	if (descriptions.length === 0) {
		log('error', isDatabaseUnavailable(problem) ? 'database_unavailable_at_start' : 'migration_failed', describeError(problem));
	}
}

if (process.argv[2] === 'migrate') {
	try {
		await applyMigrations();
	} catch (problem) {
		explain(problem);
		process.exitCode = 1;
	}
} else {
	const code = await new Promise<number>((finish) => {
		const child = fork(import.meta.filename, ['migrate']);
		child.on('error', () => finish(1));
		// There is no code if the process was stopped from outside, and that is a failure too.
		child.on('exit', (code) => finish(code ?? 1));
	});
	if (code !== 0) {
		log('error', 'not_started', { description: 'The migrations did not finish, so Foster Care was not started.' });
		process.exit(1);
	}
	await import(new URL('../build/index.js', import.meta.url).href);
}
