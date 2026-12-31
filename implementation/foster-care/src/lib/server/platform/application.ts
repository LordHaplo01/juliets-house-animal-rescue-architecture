import type { Pool } from 'pg';
import { type Environment, readConfiguration } from './configuration.ts';
import { isDatabaseUnavailable, openDatabase } from './database.ts';
import { describeError, log } from './log.ts';
import { RateLimit } from './rate-limit.ts';
import { loadSettings, recordSettingsChange, type Settings } from './settings.ts';
import { SignIn } from './sign-in.ts';

export interface Application {
	origin: string;
	settings: Settings;
	database: Pool;
	signIn: SignIn;
	signInLimit: RateLimit;
	/** Records changed settings. Does nothing once that has been done. */
	recordSettings(): Promise<void>;
}

let current: Application | undefined;

/** Checks the configuration and settings, and refuses to start if anything is wrong. */
export async function startApplication(environment: Environment): Promise<void> {
	const configuration = readConfiguration(environment);
	const loaded = loadSettings(configuration.settingsFile);
	const database = openDatabase(configuration.database);

	let recorded: Promise<void> | undefined;
	const recordSettings = () =>
		(recorded ??= recordSettingsChange(database, loaded).then(
			(changed) => {
				if (changed) log('info', 'settings_change_recorded');
			},
			(error) => {
				recorded = undefined;
				throw error;
			}
		));

	current = {
		origin: configuration.origin,
		settings: loaded.settings,
		database,
		signIn: new SignIn(configuration.signIn, configuration.origin),
		signInLimit: new RateLimit(60, 60_000),
		recordSettings
	};

	try {
		await recordSettings();
	} catch (error) {
		if (!isDatabaseUnavailable(error)) throw error;
		// It is tried again with the next request that needs the database.
		log('warn', 'database_unavailable_at_start', describeError(error));
	}
	log('info', 'started');
}

export function application(): Application {
	if (!current) throw new Error('The application has not started.');
	return current;
}

export async function stopApplication(): Promise<void> {
	await current?.database.end();
	current = undefined;
}
