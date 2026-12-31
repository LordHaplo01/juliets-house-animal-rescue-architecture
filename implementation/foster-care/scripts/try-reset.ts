import { rmSync } from 'node:fs';
import { CommandError, loadLocalEnvironment, run } from './environment.ts';
import { clearAnimals, clusterIsRunning, directory, photoDirectory, saveLocalCopy, start, stop } from './local-database.ts';
import { clusterExists } from './postgres.ts';
import { ask } from './prompt.ts';

/** Deletes every animal and photo on this computer, but only after someone types DELETE. People are kept. */
loadLocalEnvironment();
await run(async () => {
	if (!clusterExists(directory)) return console.log('There is nothing to delete.');
	if (await clusterIsRunning()) {
		throw new CommandError('Foster Care is still running. Press Ctrl+C in its window, or use "npm run db:stop", then try again.');
	}
	console.log('This deletes ALL your animals and photos on this computer. They may be real.');
	const [answer] = await ask(['Type DELETE to continue: ']);
	if (answer !== 'DELETE') return console.log('Nothing was deleted.');
	const copy = await saveLocalCopy();
	const say = console.log;
	console.log = () => {};
	try {
		await start();
		await clearAnimals();
	} finally {
		await stop();
		console.log = say;
	}
	rmSync(photoDirectory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
	console.log(`The animals and photos are deleted. A copy from just before is in ${copy}`);
});
