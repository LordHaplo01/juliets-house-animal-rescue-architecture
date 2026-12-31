import { existsSync, rmSync } from 'node:fs';
import { CommandError, loadLocalEnvironment, run } from './environment.ts';
import { applyMigrations, directory, photoDirectory, saveLocalCopy, start, stop } from './local-database.ts';
import { ask } from './prompt.ts';

async function reset(): Promise<void> {
	if (!existsSync(directory)) return console.log('There is no local database to delete.');
	console.log('This deletes ALL people, animals, and photos on this computer. They may be real.');
	const [answer] = await ask(['Type DELETE to continue: ']);
	if (answer !== 'DELETE') return console.log('Nothing was deleted.');
	const copy = await saveLocalCopy();
	for (const folder of [directory, photoDirectory]) {
		rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
	}
	console.log(`The local database is deleted. A copy from just before is in ${copy}`);
	console.log('Create a new one with: npm run db:start');
}

const commands: Record<string, () => Promise<void>> = {
	start,
	stop,
	reset,
	migrate: () => applyMigrations()
};

loadLocalEnvironment();
await run(async () => {
	const command = commands[process.argv[2] ?? ''];
	if (!command) throw new CommandError(`Choose one of: ${Object.keys(commands).join(', ')}`);
	await command();
});
