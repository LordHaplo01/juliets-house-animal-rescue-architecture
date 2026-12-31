import { createHash } from 'node:crypto';
import { beforeEach, expect, test } from 'vitest';
import { addPerson, giveRole } from '../../src/lib/server/platform/people.ts';
import { endAllSessions, endSession, findSession, startSession } from '../../src/lib/server/platform/sessions.ts';
import { history, useDatabase } from '../support/database.ts';

const db = useDatabase();
const limits = { idleDays: 14, maximumDays: 90 };
const start = new Date('2027-01-01T12:00:00Z');
const later = (days: number, ms = 0) => new Date(start.getTime() + days * 86_400_000 + ms);
let personId: string;

beforeEach(async () => {
	personId = await addPerson(db.pool, { name: 'Test Foster' }, { kind: 'operator' });
});

test('finds the person and roles for a session', async () => {
	await giveRole(db.pool, personId, 'foster', { kind: 'operator' });
	const token = await startSession(db.pool, personId, limits, start);
	expect(await findSession(db.pool, token, limits, start)).toEqual({
		id: personId,
		name: 'Test Foster',
		roles: ['foster']
	});
});

test('stores only a hash of the browser value', async () => {
	const token = await startSession(db.pool, personId, limits, start);
	expect(Buffer.from(token, 'base64url')).toHaveLength(32);
	const { rows } = await db.pool.query('SELECT * FROM platform.session WHERE person_id = $1', [personId]);
	expect(rows[0].token_hash).toEqual(createHash('sha256').update(token).digest());
	expect(JSON.stringify(rows)).not.toContain(token);
});

test('refuses values that match no session', async () => {
	await startSession(db.pool, personId, limits, start);
	for (const token of ['', 'unknown', "' OR 1=1 --"]) {
		expect(await findSession(db.pool, token, limits, start)).toBeNull();
	}
});

test('ends after the idle limit, counted from the last use', async () => {
	const token = await startSession(db.pool, personId, limits, start);
	expect(await findSession(db.pool, token, limits, later(13))).not.toBeNull();
	expect(await findSession(db.pool, token, limits, later(27, -1))).not.toBeNull();
	expect(await findSession(db.pool, token, limits, later(41))).toBeNull();
});

test('ends at the maximum age even when used every day', async () => {
	const token = await startSession(db.pool, personId, limits, start);
	for (let day = 1; day < 90; day++) expect(await findSession(db.pool, token, limits, later(day))).not.toBeNull();
	expect(await findSession(db.pool, token, limits, later(90))).toBeNull();
});

test('signing out ends only that session', async () => {
	const phone = await startSession(db.pool, personId, limits, start);
	const computer = await startSession(db.pool, personId, limits, start);
	await endSession(db.pool, phone);
	expect(await findSession(db.pool, phone, limits, start)).toBeNull();
	expect(await findSession(db.pool, computer, limits, start)).not.toBeNull();
});

test('ending all sessions signs one person out everywhere and is recorded', async () => {
	const other = await addPerson(db.pool, { name: 'Another Foster' }, { kind: 'operator' });
	const otherToken = await startSession(db.pool, other, limits, start);
	const tokens = [
		await startSession(db.pool, personId, limits, start),
		await startSession(db.pool, personId, limits, start)
	];
	expect(await endAllSessions(db.pool, personId, { kind: 'operator' })).toBe(2);
	for (const token of tokens) expect(await findSession(db.pool, token, limits, start)).toBeNull();
	expect(await findSession(db.pool, otherToken, limits, start)).not.toBeNull();
	expect((await history(db.pool, personId)).at(-1)).toMatchObject({ action: 'sessions ended', after: { ended: 2 } });
});

test('stops at once when a person is no longer active', async () => {
	const token = await startSession(db.pool, personId, limits, start);
	const { withClient } = await import('../../scripts/postgres.ts');
	await withClient(db.connections.migration, (client) =>
		client.query('UPDATE platform.person SET active = false WHERE id = $1', [personId])
	);
	expect(await findSession(db.pool, token, limits, start)).toBeNull();
});

test('deletes expired sessions when someone signs in', async () => {
	await startSession(db.pool, personId, limits, start);
	await startSession(db.pool, personId, limits, later(20));
	const { rows } = await db.pool.query('SELECT created_at FROM platform.session WHERE person_id = $1', [personId]);
	expect(rows).toEqual([{ created_at: later(20) }]);
});
