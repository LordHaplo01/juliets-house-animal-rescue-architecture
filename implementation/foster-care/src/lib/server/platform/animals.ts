import type { Transaction } from './database.ts';

/** The shared animal record (ADR-007). Every capability refers to an animal by its platform identifier. */
export const species = ['cat', 'dog', 'rabbit', 'guinea_pig', 'bird', 'other'] as const;
export type Species = (typeof species)[number];
export const sexes = ['female', 'male'] as const;
export type Sex = (typeof sexes)[number];

export interface AnimalIdentity {
	name: string;
	species: Species | null;
	sex: Sex | null;
	markings: string | null;
	birthDate: string | null;
	birthDateEstimated: boolean;
}

export async function insertAnimal(tx: Transaction, animal: AnimalIdentity): Promise<string> {
	const { rows } = await tx.query(
		`INSERT INTO platform.animal (name, species, sex, markings, birth_date, birth_date_estimated, birth_date_set_at)
		 VALUES ($1, $2, $3, $4, $5::date, $6, CASE WHEN $5::date IS NOT NULL THEN now() END) RETURNING id`,
		[animal.name, animal.species, animal.sex, animal.markings, animal.birthDate, animal.birthDateEstimated]
	);
	return rows[0].id;
}

/** Holds the record until the transaction ends, so two edits can't cross. */
export async function lockAnimal(tx: Transaction, id: string): Promise<(AnimalIdentity & { version: number }) | null> {
	const { rows } = await tx.query(
		`SELECT name, species, sex, markings, birth_date::text AS "birthDate",
			birth_date_estimated AS "birthDateEstimated", version
		 FROM platform.animal WHERE id = $1 FOR UPDATE`,
		[id]
	);
	return rows[0] ?? null;
}

export async function updateAnimal(tx: Transaction, id: string, animal: AnimalIdentity): Promise<void> {
	await tx.query(
		`UPDATE platform.animal SET name = $2, species = $3, sex = $4, markings = $5, birth_date = $6::date,
			birth_date_estimated = $7, version = version + 1,
			birth_date_set_at = CASE
				WHEN $6::date IS NULL THEN NULL
				WHEN birth_date IS DISTINCT FROM $6::date THEN now()
				ELSE birth_date_set_at END
		 WHERE id = $1`,
		[id, animal.name, animal.species, animal.sex, animal.markings, animal.birthDate, animal.birthDateEstimated]
	);
}
