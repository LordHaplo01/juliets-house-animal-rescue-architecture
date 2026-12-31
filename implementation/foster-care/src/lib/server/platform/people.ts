import type { Pool } from 'pg';
import { type Actor, recordChange } from './change-history.ts';
import { transaction } from './database.ts';

export const roles = ['foster', 'health_director', 'administrator'] as const;
export type Role = (typeof roles)[number];

export const roleNames: Record<Role, string> = {
	foster: 'Foster',
	health_director: 'Health Director',
	administrator: 'Administrator'
};

export interface Person {
	id: string;
	name: string;
	roles: Role[];
}

/** A request that can't be carried out. The message is safe to show an operator. */
export class PeopleError extends Error {
	override name = 'PeopleError';
}

export async function listPeople(pool: Pool): Promise<(Person & { signInLinked: boolean })[]> {
	const { rows } = await pool.query(
		`SELECT p.id, p.name,
			ARRAY(SELECT r.role FROM platform.person_role r WHERE r.person_id = p.id ORDER BY r.role) AS roles,
			EXISTS (SELECT FROM platform.sign_in_identity i WHERE i.person_id = p.id) AS "signInLinked"
		 FROM platform.person p WHERE p.active ORDER BY lower(p.name), p.id`
	);
	return rows;
}

export async function addPerson(pool: Pool, person: { name: string; email?: string }, actor: Actor): Promise<string> {
	const name = person.name.trim();
	const email = person.email?.trim() || null;
	if (name === '') throw new PeopleError('A name is needed.');
	if (email && !/^[^\s@]+@[^\s@]+$/.test(email)) throw new PeopleError('That email address is not valid.');
	return transaction(pool, async (tx) => {
		const { rows } = await tx.query(
			`INSERT INTO platform.person (name, email) VALUES ($1, $2)
			 ON CONFLICT (lower(email)) DO NOTHING RETURNING id`,
			[name, email]
		);
		const id: string | undefined = rows[0]?.id;
		if (!id) throw new PeopleError('Someone with that email address is already on the list.');
		await recordChange(tx, { actor, entity: 'person', entityId: id, action: 'added', after: { name, email } });
		return id;
	});
}

/** Returns false if the person already holds the role. */
export async function giveRole(pool: Pool, personId: string, role: Role, actor: Actor): Promise<boolean> {
	return transaction(pool, async (tx) => {
		const { rowCount } = await tx.query(
			`INSERT INTO platform.person_role (person_id, role) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
			[personId, role]
		);
		if (rowCount === 0) return false;
		await recordChange(tx, { actor, entity: 'person', entityId: personId, action: 'role given', after: { role } });
		return true;
	});
}
