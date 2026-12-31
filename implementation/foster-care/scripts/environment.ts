import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ConfigurationError } from '../src/lib/server/platform/configuration.ts';

export const appDirectory = resolve(import.meta.dirname, '..');
/** Outside this repository, because the repository is public. */
export const privateDirectory = resolve(appDirectory, '../../../_private/foster-care');

/**
 * Loads local settings into the environment. Values that are already set win,
 * so on a server the same commands use the container's own configuration.
 */
export function loadLocalEnvironment(): void {
	process.chdir(appDirectory);
	const files = [join(privateDirectory, 'local.env'), join(appDirectory, 'config/local-defaults.env')];
	for (const file of files) if (existsSync(file)) process.loadEnvFile(file);
}

/** Runs a command and explains expected problems without a stack trace. */
export async function run(work: () => Promise<void> | void): Promise<void> {
	try {
		await work();
	} catch (error) {
		process.exitCode = 1;
		if (error instanceof ConfigurationError) {
			console.error('Fix these before continuing:');
			for (const problem of error.problems) console.error(`  - ${problem}`);
		} else if (error instanceof Error && 'code' in error && error.code === 'ECONNREFUSED') {
			console.error('The database is not running. Start it with: npm run db:start');
		} else if (error instanceof Error && ['PeopleError', 'MigrationError', 'CommandError'].includes(error.name)) {
			console.error(error.message);
		} else {
			throw error;
		}
	}
}

/** An expected problem with a message for the person running the command. */
export class CommandError extends Error {
	override name = 'CommandError';
}
