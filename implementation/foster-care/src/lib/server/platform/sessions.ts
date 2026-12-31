import { createHash, randomBytes } from 'node:crypto';
import type { Pool } from 'pg';
import { type Actor, recordChange } from './change-history.ts';
import { transaction } from './database.ts';
import type { Person } from './people.ts';
import type { Settings } from './settings.ts';

export type SessionLimits = Settings['sessions'];

const day = 86_400_000;
// Saving the time of every request would be wasteful, and this is precise enough.
const recordUseEvery = 5 * 60_000;

const hash = (token: string) => createHash('sha256').update(token).digest();
const before = (now: Date, days: number) => new Date(now.getTime() - days * day);

/** Starts a session and returns the value for the browser. Only its hash is stored. */
export async function startSession(
	pool: Pool,
	personId: string,
	limits: SessionLimits,
	now = new Date()
): Promise<string> {
	const token = randomBytes(32).toString('base64url');
	await pool.query(`DELETE FROM platform.session WHERE created_at <= $1 OR last_used_at <= $2`, [
		before(now, limits.maximumDays),
		before(now, limits.idleDays)
	]);
	await pool.query(
		`INSERT INTO platform.session (token_hash, person_id, created_at, last_used_at) VALUES ($1, $2, $3, $3)`,
		[hash(token), personId, now]
	);
	return token;
}

/** Finds the active person for a session that is still within its time limits. */
export async function findSession(
	pool: Pool,
	token: string,
	limits: SessionLimits,
	now = new Date()
): Promise<Person | null> {
	const { rows } = await pool.query(
		`SELECT p.id, p.name, s.last_used_at,
			ARRAY(SELECT r.role FROM platform.person_role r WHERE r.person_id = p.id ORDER BY r.role) AS roles
		 FROM platform.session s JOIN platform.person p ON p.id = s.person_id
		 WHERE s.token_hash = $1 AND p.active AND s.created_at > $2 AND s.last_used_at > $3`,
		[hash(token), before(now, limits.maximumDays), before(now, limits.idleDays)]
	);
	const found = rows[0];
	if (!found) return null;
	if (now.getTime() - found.last_used_at.getTime() >= recordUseEvery) {
		await pool.query(`UPDATE platform.session SET last_used_at = $2 WHERE token_hash = $1`, [hash(token), now]);
	}
	return { id: found.id, name: found.name, roles: found.roles };
}

/** Signs out one browser. */
export async function endSession(pool: Pool, token: string): Promise<void> {
	await pool.query(`DELETE FROM platform.session WHERE token_hash = $1`, [hash(token)]);
}

/** Ends every session a person has, such as after losing a phone. */
export async function endAllSessions(pool: Pool, personId: string, actor: Actor): Promise<number> {
	return transaction(pool, async (tx) => {
		const { rowCount } = await tx.query(`DELETE FROM platform.session WHERE person_id = $1`, [personId]);
		const ended = rowCount ?? 0;
		await recordChange(tx, {
			actor,
			entity: 'person',
			entityId: personId,
			action: 'sessions ended',
			after: { ended }
		});
		return ended;
	});
}
