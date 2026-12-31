import { resolve } from 'node:path';
import { metricsFor } from '../src/lib/server/foster-care/metrics.ts';
import { loadSettings } from '../src/lib/server/platform/settings.ts';
import { ConfigurationError } from '../src/lib/server/platform/configuration.ts';
import { loadLocalEnvironment, run } from './environment.ts';

// A file can be named, so a new one can be checked before it is put in place.
const named = process.argv[2] && resolve(process.argv[2]);
loadLocalEnvironment();
await run(() => {
	const file = named ?? process.env.SETTINGS_FILE;
	if (!file) throw new ConfigurationError(['SETTINGS_FILE is blank.']);
	metricsFor(loadSettings(file).settings);
	console.log('The settings are valid.');
});
