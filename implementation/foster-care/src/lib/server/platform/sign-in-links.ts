import type { Pool } from 'pg';
import { type Actor, recordChange } from './change-history.ts';
import { transaction } from './database.ts';
import { referenceCode } from './log.ts';
import { PeopleError } from './people.ts';

/** The issuer and subject together identify an account. */
export interface Account {
	issuer: string;
	subject: string;
}

const codeLifetimeDays = 7;

export async function findLinkedPerson(pool: Pool, account: Account): Promise<{ id: string; active: boolean } | null> {
	const { rows } = await pool.query(
		`SELECT p.id, p.active FROM platform.sign_in_identity i
		 JOIN platform.person p ON p.id = i.person_id
		 WHERE i.issuer = $1 AND i.subject = $2`,
		[account.issuer, account.subject]
	);
	return rows[0] ?? null;
}

/** Remembers an account that isn't linked. Trying again shows the same code until it expires. */
export async function rememberUnlinkedAccount(pool: Pool, account: Account, now = new Date()): Promise<string> {
	const expires = new Date(now.getTime() + codeLifetimeDays * 86_400_000);
	const { rows } = await pool.query(
		`INSERT INTO platform.unlinked_sign_in AS u (issuer, subject, reference_code, expires_at)
		 VALUES ($1, $2, $3, $4)
		 ON CONFLICT (issuer, subject) DO UPDATE SET
			reference_code = CASE WHEN u.expires_at > $5 THEN u.reference_code ELSE excluded.reference_code END,
			expires_at = CASE WHEN u.expires_at > $5 THEN u.expires_at ELSE excluded.expires_at END
		 RETURNING reference_code`,
		[account.issuer, account.subject, referenceCode(), expires, now]
	);
	return rows[0].reference_code;
}

/**
 * After a record is moved to a server, links the first account that signs in to the
 * person whose record it is. It works once. The sign-in provider must allow only that person.
 */
export async function claimFirstSignIn(pool: Pool, account: Account): Promise<{ id: string; active: boolean } | null> {
	return transaction(pool, async (tx) => {
		const { rows } = await tx.query(
			`UPDATE platform.first_sign_in f SET used_at = now() FROM platform.person p
			 WHERE f.used_at IS NULL AND p.id = f.person_id AND p.active
				AND NOT EXISTS (SELECT FROM platform.sign_in_identity i WHERE i.person_id = p.id)
			 RETURNING p.id, p.active`
		);
		const person: { id: string; active: boolean } | undefined = rows[0];
		if (!person) return null;
		await tx.query(`INSERT INTO platform.sign_in_identity (issuer, subject, person_id) VALUES ($1, $2, $3)`, [
			account.issuer,
			account.subject,
			person.id
		]);
		await tx.query(`DELETE FROM platform.unlinked_sign_in WHERE issuer = $1 AND subject = $2`, [account.issuer, account.subject]);
		await recordChange(tx, {
			actor: { kind: 'system' },
			entity: 'person',
			entityId: person.id,
			action: 'first sign-in linked',
			after: account
		});
		return person;
	});
}

/** Links the account behind a reference code to a person. Each code works once. */
export async function linkSignIn(
	pool: Pool,
	code: string,
	personId: string,
	actor: Actor,
	now = new Date()
): Promise<void> {
	const compact = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
	const normalized = `${compact.slice(0, 4)}-${compact.slice(4)}`;
	await transaction(pool, async (tx) => {
		const { rows } = await tx.query(
			`DELETE FROM platform.unlinked_sign_in WHERE reference_code = $1 AND expires_at > $2
			 RETURNING issuer, subject`,
			[normalized, now]
		);
		const account: Account | undefined = rows[0];
		if (!account) {
			throw new PeopleError('That reference code was not found or has expired. Ask the person to sign in again.');
		}
		await tx.query(`INSERT INTO platform.sign_in_identity (issuer, subject, person_id) VALUES ($1, $2, $3)`, [
			account.issuer,
			account.subject,
			personId
		]);
		await recordChange(tx, { actor, entity: 'person', entityId: personId, action: 'sign-in linked', after: account });
	});
}
