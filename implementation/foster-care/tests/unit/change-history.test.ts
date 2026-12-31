import { expect, test } from 'vitest';
import { recordChange } from '../../src/lib/server/platform/change-history.ts';
import { transaction } from '../../src/lib/server/platform/database.ts';
import { addPerson } from '../../src/lib/server/platform/people.ts';
import { parseSettings, recordSettingsChange } from '../../src/lib/server/platform/settings.ts';
import { history, useDatabase } from '../support/database.ts';

const db = useDatabase();
const denied = { code: '42501' };

test('the application account cannot edit, delete, or backdate history', async () => {
	await addPerson(db.pool, { name: 'Recorded' }, { kind: 'operator' });
	await expect(db.pool.query(`UPDATE platform.change_event SET action = 'other'`)).rejects.toMatchObject(denied);
	await expect(db.pool.query(`DELETE FROM platform.change_event`)).rejects.toMatchObject(denied);
	await expect(db.pool.query(`TRUNCATE platform.change_event`)).rejects.toMatchObject(denied);
	await expect(db.pool.query(`DROP TABLE platform.change_event`)).rejects.toMatchObject(denied);
	await expect(
		db.pool.query(
			`INSERT INTO platform.change_event (occurred_at, actor_kind, entity, entity_id, action)
			 VALUES ('2020-01-01', 'system', 'person', 'x', 'added')`
		)
	).rejects.toMatchObject(denied);
});

test('a change and its history are saved together or not at all', async () => {
	const failure = new Error('stop');
	await expect(
		transaction(db.pool, async (tx) => {
			await tx.query(`INSERT INTO platform.person (name) VALUES ('Never Saved')`);
			await recordChange(tx, { actor: { kind: 'system' }, entity: 'person', entityId: 'never', action: 'added' });
			throw failure;
		})
	).rejects.toBe(failure);
	expect(await history(db.pool, 'never')).toEqual([]);
	expect((await db.pool.query(`SELECT FROM platform.person WHERE name = 'Never Saved'`)).rowCount).toBe(0);

	// History that can't be written also undoes the change.
	await expect(
		transaction(db.pool, async (tx) => {
			await tx.query(`INSERT INTO platform.person (name) VALUES ('Never Saved')`);
			await tx.query(`INSERT INTO platform.change_event (actor_kind, entity, entity_id, action) VALUES ('person', 'a', 'b', 'c')`);
		})
	).rejects.toMatchObject({ code: '23514' });
	expect((await db.pool.query(`SELECT FROM platform.person WHERE name = 'Never Saved'`)).rowCount).toBe(0);
});

test('records who made a change, with the earlier value', async () => {
	const personId = await addPerson(db.pool, { name: 'Actor' }, { kind: 'operator' });
	await transaction(db.pool, (tx) =>
		recordChange(tx, {
			actor: { kind: 'person', personId },
			entity: 'example',
			entityId: 'earlier-value',
			action: 'changed',
			before: { value: 1 },
			after: { value: 2 }
		})
	);
	expect(await history(db.pool, 'earlier-value')).toMatchObject([
		{ actor_kind: 'person', actor_person_id: personId, before: { value: 1 }, after: { value: 2 } }
	]);
});

test('records settings only when they change', async () => {
	const settings = parseSettings(
		'organization: { name: Test Rescue, timeZone: Etc/UTC }\nsessions: { idleDays: 14, maximumDays: 90 }'
	);
	expect(await recordSettingsChange(db.pool, { settings, fingerprint: 'one' })).toBe(true);
	expect(await recordSettingsChange(db.pool, { settings, fingerprint: 'one' })).toBe(false);
	const both = await Promise.all([
		recordSettingsChange(db.pool, { settings, fingerprint: 'two' }),
		recordSettingsChange(db.pool, { settings, fingerprint: 'two' })
	]);
	expect(both.filter(Boolean)).toHaveLength(1);
	const events = await history(db.pool, 'foster-care');
	expect(events.map((event) => event.action)).toEqual(['first recorded', 'changed']);
	expect(events[1]).toMatchObject({ actor_kind: 'system', before: { fingerprint: 'one' }, after: { fingerprint: 'two' } });
});
