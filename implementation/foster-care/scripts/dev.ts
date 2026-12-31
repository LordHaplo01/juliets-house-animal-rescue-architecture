import { createServer } from 'vite';
import { readConfiguration } from '../src/lib/server/platform/configuration.ts';
import { loadSettings } from '../src/lib/server/platform/settings.ts';
import { CommandError, loadLocalEnvironment, run } from './environment.ts';
import { withClient } from './postgres.ts';

loadLocalEnvironment();
await run(async () => {
	// Vite starts the application only when the first page opens, so problems are found here.
	const configuration = readConfiguration(process.env);
	loadSettings(configuration.settingsFile);
	await withClient(configuration.database, (client) => client.query('SELECT 1'));

	const server = await createServer();
	await server.listen().catch((error: Error) => {
		if (!error.message.includes('already in use')) throw error;
		throw new CommandError('Port 5173 is in use. Foster Care may already be running in another terminal.');
	});
	server.printUrls();
	console.log('  Press Ctrl+C to stop.');
});
