import { existsSync } from 'node:fs';
import type { Pool } from 'pg';
import { type AssistantConfiguration, checkBodySizeLimit, ConfigurationError, type Environment, readConfiguration } from './configuration.ts';
import { isDatabaseUnavailable, openDatabase } from './database.ts';
import { DocumentStore } from './documents.ts';
import { describeError, log } from './log.ts';
import { PhotoPreparation, preparationProgram } from './photo-preparation.ts';
import { RateLimit } from './rate-limit.ts';
import { loadSettings, recordSettingsChange, type Settings } from './settings.ts';
import { SignIn } from './sign-in.ts';

export interface Application {
	origin: string;
	settings: Settings;
	database: Pool;
	documents: DocumentStore;
	preparation: PhotoPreparation;
	uploadLimit: RateLimit;
	intakeAssistant: AssistantConfiguration | null;
	/** For each person */
	intakeAssistantLimit: RateLimit;
	signIn: SignIn;
	signInLimit: RateLimit;
	/** Records changed settings. Does nothing once that has been done. */
	recordSettings(): Promise<void>;
}

let current: Application | undefined;
let maintenance: NodeJS.Timeout[] = [];

/** Checks the configuration and settings, and refuses to start if anything is wrong. */
export async function startApplication(environment: Environment, { checkBodySize = false } = {}): Promise<void> {
	const configuration = readConfiguration(environment);
	const loaded = loadSettings(configuration.settingsFile);
	const { maximumMegabytes, maximumMegapixels } = loaded.settings.photos;
	if (checkBodySize) checkBodySizeLimit(environment, maximumMegabytes);
	if (!existsSync(preparationProgram())) throw new ConfigurationError(['workers/prepare-photo.ts is missing.']);
	let documents: DocumentStore;
	try {
		documents = new DocumentStore(configuration.photoDirectory, maximumMegabytes * 1024 ** 2);
	} catch {
		throw new ConfigurationError(["The folder named by PHOTO_DIRECTORY can't be used."]);
	}
	const database = openDatabase(configuration.database);

	const preparation = new PhotoPreparation(database, documents, maximumMegapixels);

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
		documents,
		preparation,
		uploadLimit: new RateLimit(200, 10 * 60_000),
		intakeAssistant: configuration.intakeAssistant,
		intakeAssistantLimit: new RateLimit(20, 10 * 60_000),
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
	// Photos left waiting by a restart, or by a problem that has passed, are picked up again.
	void preparation.wake();
	const minutes = (count: number, work: () => Promise<unknown>) =>
		setInterval(() => work().catch((error) => log('error', 'maintenance_failed', describeError(error))), count * 60_000).unref();
	maintenance = [minutes(5, () => preparation.wake()), minutes(6 * 60, () => documents.checkFiles(database))];
	log('info', 'started', { intakeAssistant: configuration.intakeAssistant ? 'on' : 'off' });
}

export function application(): Application {
	if (!current) throw new Error('The application has not started.');
	return current;
}

export async function stopApplication(): Promise<void> {
	for (const timer of maintenance) clearInterval(timer);
	await current?.preparation.stop();
	await current?.database.end();
	current = undefined;
}
