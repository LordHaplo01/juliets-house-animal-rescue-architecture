import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import pg from 'pg';

/**
 * Runs real PostgreSQL 18 from the embedded-postgres development package. It is
 * for local development and tests only. The server uses the official container, and
 * only creates its accounts and database with the functions below.
 */
export interface Server {
	/** This computer, unless another one is named. */
	host?: string;
	port: number;
	adminPassword: string;
}

export interface Cluster extends Server {
	directory: string;
}

export const databaseName = 'volunteer_platform';
export const accounts = { app: 'foster_care_app', migration: 'platform_migration', backup: 'platform_backup' } as const;

const admin = 'postgres';

export function clusterExists(directory: string): boolean {
	return existsSync(join(directory, 'data', 'PG_VERSION'));
}

export async function createCluster({ directory, adminPassword }: Cluster): Promise<void> {
	mkdirSync(directory, { recursive: true });
	const passwordFile = join(directory, 'initial-password');
	writeFileSync(passwordFile, adminPassword, { mode: 0o600 });
	try {
		await execute('initdb', [
			`--pgdata=${join(directory, 'data')}`,
			`--username=${admin}`,
			`--pwfile=${passwordFile}`,
			'--auth=scram-sha-256',
			'--encoding=UTF8',
			'--locale-provider=builtin',
			'--builtin-locale=C.UTF-8',
			'--locale=C'
		]);
	} finally {
		rmSync(passwordFile, { force: true });
	}
}

/** Starts PostgreSQL so that only this computer can reach it. */
export async function startCluster({ directory, port }: Cluster): Promise<void> {
	const options = [
		`-p ${port}`,
		'-c listen_addresses=127.0.0.1',
		// Keep the values in statements, such as names, out of the log.
		'-c log_min_error_statement=panic',
		'-c log_error_verbosity=terse'
	].join(' ');
	await execute('pg_ctl', [
		'start',
		'--wait',
		'--timeout=30',
		`--pgdata=${join(directory, 'data')}`,
		`--log=${join(directory, 'postgres.log')}`,
		`--options=${options}`
	]);
}

export async function stopCluster(directory: string, mode: 'fast' | 'immediate' = 'fast'): Promise<void> {
	await execute('pg_ctl', ['stop', '--wait', `--mode=${mode}`, `--pgdata=${join(directory, 'data')}`]);
}

export async function isRunning(directory: string): Promise<boolean> {
	if (!clusterExists(directory)) return false;
	return (await exitCode('pg_ctl', ['status', `--pgdata=${join(directory, 'data')}`])) === 0;
}

/**
 * Creates the two accounts the design requires, or updates their passwords.
 * Neither can create databases or accounts.
 */
export async function createAccounts(cluster: Server, passwords: { app: string; migration: string }): Promise<void> {
	await withClient(connection(cluster, admin, cluster.adminPassword, 'postgres'), async (client) => {
		for (const account of ['app', 'migration'] as const) {
			const { rowCount } = await client.query('SELECT FROM pg_roles WHERE rolname = $1', [accounts[account]]);
			const verb = rowCount ? 'ALTER' : 'CREATE';
			await client.query(
				`${verb} ROLE ${accounts[account]} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT
				 PASSWORD ${client.escapeLiteral(passwords[account])}`
			);
		}
	});
}

/** Creates a database that the migration account owns. The application account can only connect. */
export async function createDatabase(cluster: Server, name = databaseName): Promise<void> {
	await withClient(connection(cluster, admin, cluster.adminPassword, 'postgres'), async (client) => {
		const { rowCount } = await client.query('SELECT FROM pg_database WHERE datname = $1', [name]);
		if (rowCount) return;
		const database = client.escapeIdentifier(name);
		await client.query(`CREATE DATABASE ${database} OWNER ${accounts.migration}`);
		await client.query(`REVOKE ALL ON DATABASE ${database} FROM PUBLIC`);
		await client.query(`GRANT CONNECT ON DATABASE ${database} TO ${accounts.app}`);
	});
}

export function connection(cluster: Server, user: string, password: string, database = databaseName) {
	return { host: cluster.host ?? '127.0.0.1', port: cluster.port, user, password, database };
}

export async function withClient<T>(options: pg.ClientConfig, work: (client: pg.Client) => Promise<T>): Promise<T> {
	const client = new pg.Client(options);
	await client.connect();
	try {
		return await work(client);
	} finally {
		await client.end();
	}
}

async function execute(program: 'initdb' | 'pg_ctl', args: string[]): Promise<void> {
	const code = await exitCode(program, args);
	if (code !== 0) throw new Error(`${program} ${args[0]} failed with code ${code}.`);
}

async function exitCode(program: 'initdb' | 'pg_ctl', args: string[]): Promise<number | null> {
	const programs = await locatePrograms();
	return new Promise((resolve, reject) => {
		// PostgreSQL keeps running after pg_ctl exits. It must not hold this
		// terminal open, or stop when someone presses Ctrl+C in it.
		const child = spawn(programs[program], args, { stdio: 'ignore', detached: true, windowsHide: true });
		child.on('error', reject);
		child.on('exit', resolve);
	});
}

async function locatePrograms(): Promise<Record<'initdb' | 'pg_ctl', string>> {
	const platform = process.platform === 'win32' ? 'windows' : process.platform;
	// The programs come with embedded-postgres, so they are found from there.
	const require = createRequire(createRequire(import.meta.url).resolve('embedded-postgres'));
	return import(pathToFileURL(require.resolve(`@embedded-postgres/${platform}-${process.arch}`)).href);
}
