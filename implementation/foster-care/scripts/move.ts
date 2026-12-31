import { mkdirSync, readFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { loadSettings } from '../src/lib/server/platform/settings.ts';
import { CommandError, loadLocalEnvironment, privateDirectory, run } from './environment.ts';
import * as database from './local-database.ts';
import { completeSettingsFile } from './private-files.ts';
import { askForName, madeUpName } from './prompt.ts';
import { writeRecordFile } from './record-file.ts';

/** Packs this computer's record into one file for the server. Nothing here is changed or removed, except a made-up name. */
const inUse = (host: string) =>
	new Promise<boolean>((resolve) => {
		const socket = connect({ port: 5173, host, timeout: 1000 });
		const finish = (result: boolean) => () => (socket.destroy(), resolve(result));
		socket.on('connect', finish(true)).on('error', finish(false)).on('timeout', finish(false));
	});

loadLocalEnvironment();
await run(async () => {
	if (!database.exists()) throw new CommandError('There are no animals on this computer to move.');
	if ((await inUse('127.0.0.1')) || (await inUse('::1'))) {
		throw new CommandError('Foster Care is open. Press Ctrl+C in its window, then try again.');
	}
	const settingsFile = join(privateDirectory, 'settings.yaml');
	await completeSettingsFile(() => askForName("What is your rescue's name?", 80), Intl.DateTimeFormat().resolvedOptions().timeZone);
	loadSettings(settingsFile);

	const say = console.log.bind(console);
	console.log = () => {};
	await database.saveLocalCopy();
	say('Saved a copy. Packing your animals and photos...');
	try {
		await database.start();
		const target = join(privateDirectory, 'move', 'foster-care-record.gz');
		mkdirSync(join(privateDirectory, 'move'), { recursive: true });
		const { totals, photos } = await database.asOwner(async (client) => {
			// The person who uses the test sign-in on this computer
			const { rows } = await client.query(
				`SELECT DISTINCT p.id, p.name FROM platform.person p JOIN platform.sign_in_identity i ON i.person_id = p.id
				 WHERE p.active AND i.issuer LIKE 'http://localhost:%'`
			);
			if (rows.length !== 1) throw new CommandError('It is not clear which person is you, so nothing was packed.');
			const [{ id, name }] = rows;
			if (name === madeUpName) await database.renamePerson(id, await askForName('What should Foster Care call you?', 60));
			return writeRecordFile(target, client, {
				photoDirectory: database.photoDirectory,
				settings: readFileSync(settingsFile, 'utf8'),
				person: id
			});
		});
		const originals = totals['platform.document']?.rows ?? 0;
		say(`\nPacked ${totals['platform.animal']?.rows ?? 0} animals and ${originals} photos (${photos} files) into:\n${target}`);
		say('\nThe file is private and is not encrypted. Copy it only to your server.');
		say('Do not add anything on this computer after this, because it would not be on the server.');
	} finally {
		await database.stop();
	}
});
