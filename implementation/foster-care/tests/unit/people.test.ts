import { expect, test } from 'vitest';
import { addPerson, giveRole, listPeople, PeopleError } from '../../src/lib/server/platform/people.ts';
import { findLinkedPerson, linkSignIn, rememberUnlinkedAccount } from '../../src/lib/server/platform/sign-in-links.ts';
import { history, useDatabase } from '../support/database.ts';

const db = useDatabase();
const operator = { kind: 'operator' } as const;
const issuer = 'https://sign-in.example/';

test('adds a person with no role and no sign-in, and records it', async () => {
	const id = await addPerson(db.pool, { name: '  Test Foster ', email: ' foster@example.com ' }, operator);
	expect(await listPeople(db.pool)).toContainEqual({ id, name: 'Test Foster', roles: [], signInLinked: false });
	expect(await history(db.pool, id)).toEqual([
		{
			actor_kind: 'operator',
			actor_person_id: null,
			entity: 'person',
			action: 'added',
			before: null,
			after: { name: 'Test Foster', email: 'foster@example.com' }
		}
	]);
});

test('refuses a blank name, a bad email address, and a repeated email address', async () => {
	await expect(addPerson(db.pool, { name: '  ' }, operator)).rejects.toBeInstanceOf(PeopleError);
	await expect(addPerson(db.pool, { name: 'Test', email: 'nowhere' }, operator)).rejects.toBeInstanceOf(PeopleError);
	await addPerson(db.pool, { name: 'First', email: 'same@example.com' }, operator);
	await expect(addPerson(db.pool, { name: 'Second', email: 'SAME@example.com' }, operator)).rejects.toBeInstanceOf(
		PeopleError
	);
});

test('gives several roles, each recorded once', async () => {
	const id = await addPerson(db.pool, { name: 'Two Roles' }, operator);
	expect(await giveRole(db.pool, id, 'foster', operator)).toBe(true);
	expect(await giveRole(db.pool, id, 'administrator', operator)).toBe(true);
	expect(await giveRole(db.pool, id, 'foster', operator)).toBe(false);
	expect((await listPeople(db.pool)).find((person) => person.id === id)?.roles).toEqual(['administrator', 'foster']);
	expect((await history(db.pool, id)).filter((event) => event.action === 'role given')).toHaveLength(2);
});

test('links an account by its reference code, once, and records it', async () => {
	const id = await addPerson(db.pool, { name: 'Linked' }, operator);
	const account = { issuer, subject: 'link-once' };
	expect(await findLinkedPerson(db.pool, account)).toBeNull();
	const code = await rememberUnlinkedAccount(db.pool, account);
	expect(code).toMatch(/^[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}$/);
	expect(await rememberUnlinkedAccount(db.pool, account)).toBe(code);

	await linkSignIn(db.pool, ` ${code.toLowerCase().replace('-', ' ')} `, id, operator);
	expect(await findLinkedPerson(db.pool, account)).toEqual({ id, active: true });
	expect((await history(db.pool, id)).at(-1)).toMatchObject({ action: 'sign-in linked', after: account });
	await expect(linkSignIn(db.pool, code, id, operator)).rejects.toBeInstanceOf(PeopleError);
});

test('treats the same subject from another issuer as a different account', async () => {
	const id = await addPerson(db.pool, { name: 'One Issuer' }, operator);
	await linkSignIn(db.pool, await rememberUnlinkedAccount(db.pool, { issuer, subject: 'shared' }), id, operator);
	expect(await findLinkedPerson(db.pool, { issuer: 'https://other.example/', subject: 'shared' })).toBeNull();
});

test('refuses an expired code and gives a new one at the next sign-in', async () => {
	const id = await addPerson(db.pool, { name: 'Late' }, operator);
	const account = { issuer, subject: 'late' };
	const first = new Date('2027-01-01T00:00:00Z');
	const eightDaysLater = new Date('2027-01-09T00:00:00Z');
	const code = await rememberUnlinkedAccount(db.pool, account, first);
	await expect(linkSignIn(db.pool, code, id, operator, eightDaysLater)).rejects.toBeInstanceOf(PeopleError);
	expect(await rememberUnlinkedAccount(db.pool, account, eightDaysLater)).not.toBe(code);
});
