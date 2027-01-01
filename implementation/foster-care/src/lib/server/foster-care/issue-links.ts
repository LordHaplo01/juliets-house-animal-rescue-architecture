import type { Pool } from 'pg';
import { recordChange } from '../platform/change-history.ts';
import type { Transaction } from '../platform/database.ts';
import type { Person } from '../platform/people.ts';
import { InputError, isId } from './problems.ts';

/** Which updates are about which health issues. Updates and issues both use this. */
export interface IssueName {
	id: string;
	title: string;
}

/** The issues of the update that a query calls "u". */
export const issuesOf = `(SELECT coalesce(json_agg(json_build_object('id', i.id, 'title', i.title) ORDER BY i.recorded_at, i.id), '[]'::json)
	FROM foster_care.issue_update l JOIN foster_care.health_issue i ON i.id = l.issue_id WHERE l.update_id = u.id AND i.removed_at IS NULL)`;

/** What an update can be about: issues that aren't resolved, and any it is already linked to. */
export async function issuesToChoose(database: Pool, animalId: string, updateId: string | null = null): Promise<(IssueName & { linked: boolean })[]> {
	const { rows } = await database.query(
		`SELECT * FROM (
			SELECT i.id, i.title, i.status, i.recorded_at,
				EXISTS (SELECT FROM foster_care.issue_update l WHERE l.issue_id = i.id AND l.update_id = $2::uuid) AS linked
			FROM foster_care.health_issue i WHERE i.animal_id = $1 AND i.removed_at IS NULL
		 ) i WHERE i.status <> 'resolved' OR i.linked ORDER BY i.recorded_at DESC, i.id`,
		[animalId, updateId]
	);
	return rows.map(({ id, title, linked }) => ({ id, title, linked }));
}

/** Links an update to exactly these issues. Links to removed issues are left alone. */
export async function setIssuesOfUpdate(tx: Transaction, person: Person, animalId: string, updateId: string, wanted: string[]): Promise<void> {
	const chosen = [...new Set(wanted)];
	const found = chosen.every(isId)
		? await tx.query(
				`SELECT id FROM foster_care.health_issue WHERE id = ANY($1::uuid[]) AND animal_id = $2 AND removed_at IS NULL ORDER BY id FOR UPDATE`,
				[chosen, animalId]
			)
		: { rows: [] };
	if (found.rows.length !== chosen.length) {
		throw new InputError({ issue: 'One of these issues is no longer here. Reload the page, then choose again.' });
	}
	const { rows } = await tx.query(
		`SELECT l.issue_id AS id FROM foster_care.issue_update l JOIN foster_care.health_issue i ON i.id = l.issue_id
		 WHERE l.update_id = $1 AND i.removed_at IS NULL`,
		[updateId]
	);
	const current: string[] = rows.map((row) => row.id);
	for (const id of chosen) if (!current.includes(id)) await changeLink(tx, person, animalId, id, updateId, true);
	for (const id of current) if (!chosen.includes(id)) await changeLink(tx, person, animalId, id, updateId, false);
}

/** Adds or takes away one link, and records it with the issue. Doing it twice changes nothing. */
export async function changeLink(
	tx: Transaction,
	person: Person,
	animalId: string,
	issueId: string,
	updateId: string,
	linked: boolean
): Promise<void> {
	const { rowCount } = linked
		? await tx.query(`INSERT INTO foster_care.issue_update (issue_id, update_id, animal_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [
				issueId,
				updateId,
				animalId
			])
		: await tx.query(`DELETE FROM foster_care.issue_update WHERE issue_id = $1 AND update_id = $2 AND animal_id = $3`, [
				issueId,
				updateId,
				animalId
			]);
	if (!rowCount) return;
	await recordChange(tx, {
		actor: { kind: 'person', personId: person.id },
		entity: 'issue',
		entityId: issueId,
		action: linked ? 'update linked' : 'update unlinked',
		[linked ? 'after' : 'before']: { updateId }
	});
}

/** An issue belongs to one animal, so an update that moves to another one loses its links. */
export async function takeAwayLinks(tx: Transaction, person: Person, animalId: string, updateId: string): Promise<void> {
	const { rows } = await tx.query(`SELECT issue_id AS id FROM foster_care.issue_update WHERE update_id = $1`, [updateId]);
	for (const row of rows) await changeLink(tx, person, animalId, row.id, updateId, false);
}
