import type { Pool } from 'pg';
import type { Actor } from '../src/lib/server/platform/change-history.ts';
import { readDatabaseConfiguration } from '../src/lib/server/platform/configuration.ts';
import { openDatabase } from '../src/lib/server/platform/database.ts';
import { addPerson, giveRole, listPeople, roleNames, roles } from '../src/lib/server/platform/people.ts';
import { endAllSessions } from '../src/lib/server/platform/sessions.ts';
import { linkSignIn } from '../src/lib/server/platform/sign-in-links.ts';
import { CommandError, loadLocalEnvironment, run } from './environment.ts';
import { ask, numbered, pick } from './prompt.ts';

const operator: Actor = { kind: 'operator' };

async function people(database: Pool) {
	const list = await listPeople(database);
	if (list.length === 0) throw new CommandError('Nobody is on the list yet. Add someone with: npm run person:add');
	const text = numbered(
		list.map(
			(person) =>
				`${person.name} (${person.roles.map((role) => roleNames[role]).join(', ') || 'no role'}; ` +
				`${person.signInLinked ? 'sign-in linked' : 'no sign-in'})`
		)
	);
	return { list, text };
}

const commands: Record<string, (database: Pool) => Promise<void>> = {
	async 'person:add'(database) {
		const [name = '', email] = await ask(['Name: ', 'Email (optional, press Enter to skip): ']);
		await addPerson(database, { name, email }, operator);
		console.log('Added. Next, give a role with: npm run role:give');
	},

	async 'person:list'(database) {
		console.log((await people(database)).text);
	},

	async 'role:give'(database) {
		const { list, text } = await people(database);
		const [who, which] = await ask([
			`${text}\nNumber of the person: `,
			`${numbered(roles.map((role) => roleNames[role]))}\nNumber of the role: `
		]);
		const given = await giveRole(database, pick(list, who).id, pick(roles, which), operator);
		console.log(given ? 'The role was given.' : 'That person already has the role.');
	},

	async 'sign-in:link'(database) {
		const { list, text } = await people(database);
		console.log('Confirm that the code came from the person it will be linked to.');
		const [code = '', who] = await ask(['Reference code: ', `${text}\nNumber of the person: `]);
		await linkSignIn(database, code, pick(list, who).id, operator);
		console.log('Linked. The person can sign in now.');
	},

	async 'sessions:end'(database) {
		const { list, text } = await people(database);
		const [who] = await ask([`${text}\nNumber of the person to sign out everywhere: `]);
		const ended = await endAllSessions(database, pick(list, who).id, operator);
		console.log(`Ended ${ended} ${ended === 1 ? 'session' : 'sessions'}.`);
	}
};

loadLocalEnvironment();
await run(async () => {
	const command = commands[process.argv[2] ?? ''];
	if (!command) throw new CommandError(`Choose one of: ${Object.keys(commands).join(', ')}`);
	const database = openDatabase(readDatabaseConfiguration(process.env));
	try {
		await command(database);
	} finally {
		await database.end();
	}
});
