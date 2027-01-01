import type { Pool } from 'pg';
import { lockAnimal } from '../platform/animals.ts';
import { recordChange } from '../platform/change-history.ts';
import { type Transaction, transaction } from '../platform/database.ts';
import type { Person } from '../platform/people.ts';
import { listFosters, type Resources } from './animals.ts';
import { requirePermission } from './permissions.ts';
import { ChangedElsewhereError, InputError, NotFoundError, requireId } from './problems.ts';

interface Assignment {
	id: string;
	personId: string;
	name: string;
	current: boolean;
}

async function latestAssignment(database: Pool | Transaction, animalId: string): Promise<Assignment | undefined> {
	const { rows } = await database.query(
		`SELECT f.id, f.person_id AS "personId", p.name, f.ended_at IS NULL AS current
		 FROM foster_care.foster_assignment f JOIN platform.person p ON p.id = f.person_id
		 WHERE f.animal_id = $1 ORDER BY f.started_at DESC, f.ended_at DESC NULLS FIRST LIMIT 1`,
		[animalId]
	);
	return rows[0];
}

export interface FosterForm {
	animal: { id: string; name: string };
	fosters: { id: string; name: string }[];
	current: { id: string; name: string } | null;
	/** Which assignment the form was opened with, or blank */
	assignment: string;
}

export async function getFosterForm({ database }: Pick<Resources, 'database'>, person: Person | null, animalId: string): Promise<FosterForm> {
	requirePermission(person, 'choose foster');
	const { rows } = await database.query(`SELECT id, name FROM platform.animal WHERE id = $1`, [requireId(animalId)]);
	if (!rows[0]) throw new NotFoundError();
	const latest = await latestAssignment(database, animalId);
	return {
		animal: rows[0],
		fosters: await listFosters(database),
		current: latest ? { id: latest.personId, name: latest.name } : null,
		assignment: latest?.id ?? ''
	};
}

/**
 * Assigns a foster, or moves the animal to a different one. Earlier assignments are kept.
 * If someone else changed the foster after the form was opened, nothing is saved.
 */
export async function setFoster(
	{ database }: Pick<Resources, 'database'>,
	person: Person | null,
	animalId: string,
	wanted: { foster: string; assignment: string }
): Promise<void> {
	requirePermission(person, 'choose foster');
	requireId(animalId);
	await transaction(database, async (tx) => {
		// Two Administrators at once take turns here.
		if (!(await lockAnimal(tx, animalId))) throw new NotFoundError();
		const latest = await latestAssignment(tx, animalId);
		// Also the same form sent again after a lost connection
		if (latest?.current && latest.personId === wanted.foster) return;
		if ((latest?.id ?? '') !== wanted.assignment) throw new ChangedElsewhereError();
		if (!(await listFosters(tx)).some((foster) => foster.id === wanted.foster)) throw new InputError({ foster: 'Choose a foster from the list.' });

		if (latest?.current) await tx.query(`UPDATE foster_care.foster_assignment SET ended_at = now() WHERE id = $1`, [latest.id]);
		await tx.query(`INSERT INTO foster_care.foster_assignment (animal_id, person_id) VALUES ($1, $2)`, [animalId, wanted.foster]);
		await recordChange(tx, {
			actor: { kind: 'person', personId: person.id },
			entity: 'animal',
			entityId: animalId,
			action: latest ? 'foster changed' : 'foster assigned',
			before: latest && { personId: latest.personId },
			after: { personId: wanted.foster }
		});
	});
}
