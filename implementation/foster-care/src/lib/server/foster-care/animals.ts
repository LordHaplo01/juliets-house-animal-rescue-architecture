import type { Pool } from 'pg';
import { type AnimalIdentity, insertAnimal, lockAnimal, type Sex, sexes, type Species, species, updateAnimal } from '../platform/animals.ts';
import { recordChange } from '../platform/change-history.ts';
import { type Transaction, transaction } from '../platform/database.ts';
import {
	type Age,
	ageOn,
	type AgeUnit,
	ageUnits,
	birthDateFromAge,
	dateIn,
	describeAge,
	describeDate,
	describeDayBriefly,
	parseDate
} from '../platform/dates.ts';
import type { DocumentStore } from '../platform/documents.ts';
import type { Person } from '../platform/people.ts';
import type { PhotoPreparation } from '../platform/photo-preparation.ts';
import type { Settings } from '../platform/settings.ts';
import { can, type Fostered, requirePermission } from './permissions.ts';
import { displayPhotos, photosOfAnimal, type PhotoTile, type ShownPhoto } from './photos.ts';
import { ChangedElsewhereError, InputError, isId, NotFoundError, requireId } from './problems.ts';

/** What the services use. The running application provides it, and so do tests and local commands. */
export interface Resources {
	database: Pool;
	documents: DocumentStore;
	preparation: PhotoPreparation;
	settings: Settings;
}

export const speciesNames: Record<Species, string> = {
	cat: 'Cat',
	dog: 'Dog',
	rabbit: 'Rabbit',
	guinea_pig: 'Guinea pig',
	bird: 'Bird',
	other: 'Something else'
};
export const sexNames: Record<Sex, string> = { female: 'Female', male: 'Male' };

/** The latest assignment decides, so the last foster keeps the record after an animal leaves care. */
export const latestFoster = `(SELECT f.person_id FROM foster_care.foster_assignment f WHERE f.animal_id = a.id
	ORDER BY f.started_at DESC, f.ended_at DESC NULLS FIRST LIMIT 1)`;

/** Finds who fosters an animal. Every change to an animal starts here. */
export async function findFostered(database: Pool | Transaction, animalId: string): Promise<Fostered> {
	const { rows } = await database.query(`SELECT ${latestFoster} AS "fosterId" FROM platform.animal a WHERE a.id = $1`, [
		requireId(animalId)
	]);
	if (!rows[0]) throw new NotFoundError();
	return rows[0];
}

// ---------------------------------------------------------------------------
// Reading what a person typed

/** The form's text, exactly as typed, so it can be shown again if something needs fixing. */
export type AnimalFields = Partial<Record<(typeof animalFieldNames)[number], string>>;
export const animalFieldNames = [
	'name',
	'species',
	'sex',
	'markings',
	'birth',
	'birthDate',
	'ageAmount',
	'ageUnit',
	'litter',
	'newLitter',
	'personalLine',
	'foster',
	'requestKey',
	'version'
] as const;

const oldest = 60;

function readFields(fields: AnimalFields, today: string, before?: AnimalIdentity) {
	const problems: Record<string, string> = {};
	const text = (field: 'name' | 'markings' | 'newLitter' | 'personalLine', most: number) => {
		const value = fields[field]?.trim().replace(/\s+/g, ' ') ?? '';
		if ([...value].length > most) problems[field] = `Keep this to ${most} characters or fewer.`;
		return value || null;
	};
	const choice = <T extends string>(field: 'species' | 'sex', choices: readonly T[]) => {
		const value = fields[field] ?? '';
		if (value !== '' && !choices.includes(value as T)) problems[field] = 'Choose one from the list.';
		return (value || null) as T | null;
	};

	const name = text('name', 60);
	if (!name) problems.name = 'Add a name. A temporary label, such as "Gray kitten", is fine.';

	let birthDate: string | null = null;
	const birthDateEstimated = fields.birth === 'estimated';
	if (fields.birth === 'exact') {
		birthDate = parseDate(fields.birthDate ?? '') ?? null;
		if (!birthDate) problems.birthDate = 'Enter the full date, or choose "Not sure".';
		else if (birthDate > today) problems.birthDate = "A birthday can't be in the future.";
		else if (birthDate < birthDateFromAge({ amount: oldest, unit: 'years' }, today)) problems.birthDate = 'Check the year.';
	} else if (birthDateEstimated) {
		const typed = fields.ageAmount?.trim() ?? '';
		const amount = Number(typed);
		const unit = ageUnits.find((item) => item === fields.ageUnit);
		const years = { days: 1 / 365, weeks: 1 / 52, months: 1 / 12, years: 1 };
		if (!/^\d+$/.test(typed)) problems.ageAmount = 'Enter a whole number, or choose "Not sure".';
		else if (!unit) problems.ageAmount = 'Choose days, weeks, months, or years.';
		else if (amount * years[unit] > oldest) problems.ageAmount = 'That age looks too high.';
		else {
			const shown = before?.birthDate && before.birthDateEstimated ? ageOn(before.birthDate, today) : undefined;
			// Saving an unchanged estimate must not move the birth date.
			const unchanged = shown?.amount === amount && shown.unit === unit;
			birthDate = unchanged ? (before?.birthDate ?? null) : birthDateFromAge({ amount, unit }, today);
		}
	}

	const litter = fields.litter ?? '';
	const newLitter = litter === 'new' ? text('newLitter', 60) : null;
	if (litter === 'new' && !newLitter) problems.newLitter ??= 'Give the litter a name.';
	if (litter !== '' && litter !== 'new' && !isId(litter)) problems.litter = 'Choose one from the list.';

	const identity: AnimalIdentity = {
		name: name ?? '',
		species: choice('species', species),
		sex: choice('sex', sexes),
		markings: text('markings', 100),
		birthDate,
		birthDateEstimated
	};
	const personalLine = text('personalLine', 140);
	if (Object.keys(problems).length > 0) throw new InputError(problems);
	return { identity, personalLine, litterId: litter === '' || litter === 'new' ? null : litter, newLitter };
}

/** Finds the chosen litter or creates the new one. */
async function resolveLitter(tx: Transaction, person: Person, chosen: { litterId: string | null; newLitter: string | null }) {
	if (chosen.newLitter) {
		const { rows } = await tx.query(
			`INSERT INTO foster_care.litter (name) VALUES ($1) ON CONFLICT (lower(name)) DO NOTHING RETURNING id`,
			[chosen.newLitter]
		);
		if (!rows[0]) {
			throw new InputError({ newLitter: 'There is already a litter with that name. Choose it from the list, or use another name.' });
		}
		await recordChange(tx, {
			actor: { kind: 'person', personId: person.id },
			entity: 'litter',
			entityId: rows[0].id,
			action: 'added',
			after: { name: chosen.newLitter }
		});
		return rows[0].id as string;
	}
	if (chosen.litterId) {
		const { rowCount } = await tx.query(`SELECT FROM foster_care.litter WHERE id = $1`, [chosen.litterId]);
		if (!rowCount) throw new InputError({ litter: 'Choose one from the list.' });
	}
	return chosen.litterId;
}

// ---------------------------------------------------------------------------
// Adding and editing

export interface AnimalForm {
	/** An Administrator can add an animal for any foster, or for no one yet. Nobody else has this choice. */
	fosters: { id: string; name: string }[] | null;
	litters: { id: string; name: string; animals: string }[];
	fields: AnimalFields;
}

async function listLitters(database: Pool) {
	const { rows } = await database.query(
		`SELECT l.id, l.name, coalesce(string_agg(a.name, ', ' ORDER BY a.created_at, a.id), '') AS animals
		 FROM foster_care.litter l
		 LEFT JOIN foster_care.foster_profile p ON p.litter_id = l.id
		 LEFT JOIN platform.animal a ON a.id = p.animal_id
		 GROUP BY l.id ORDER BY l.created_at DESC, l.id`
	);
	return rows as AnimalForm['litters'];
}

/** Active people with the foster role */
export async function listFosters(database: Pool | Transaction): Promise<{ id: string; name: string }[]> {
	const { rows } = await database.query(
		`SELECT p.id, p.name FROM platform.person p JOIN platform.person_role r ON r.person_id = p.id AND r.role = 'foster'
		 WHERE p.active ORDER BY lower(p.name), p.id`
	);
	return rows;
}

/** What a form sends for "No one yet" */
export const noFoster = 'none';

/** Who will foster a new animal. Only an Administrator has a choice, so anything that someone else sends is ignored. */
export async function chooseFoster(database: Pool, person: Person, wanted: string | undefined, problem: string): Promise<string | null> {
	const chooses: boolean = can(person, 'choose foster');
	if (!chooses) return person.id;
	if (wanted === noFoster) return null;
	const chosen = (await listFosters(database)).find((foster) => foster.id === wanted);
	if (!chosen) throw new InputError({ foster: problem });
	return chosen.id;
}

export interface NewAnimal {
	identity: AnimalIdentity;
	litterId: string | null;
	personalLine: string | null;
	requestKey: string;
	/** Null for no one yet */
	fosterId: string | null;
	/** The intake report it came from */
	intakeId?: string;
}

/** Adds an animal with its profile, its foster if there is one, and its history. */
export async function createAnimal(tx: Transaction, person: Person, animal: NewAnimal): Promise<string> {
	const { identity, litterId, personalLine, requestKey, fosterId, intakeId } = animal;
	const actor = { kind: 'person', personId: person.id } as const;
	const id = await insertAnimal(tx, identity);
	await tx.query(
		`INSERT INTO foster_care.foster_profile (animal_id, litter_id, personal_line, request_key) VALUES ($1, $2, $3, $4)`,
		[id, litterId, personalLine, requestKey]
	);
	await recordChange(tx, { actor, entity: 'animal', entityId: id, action: 'added', after: { ...identity, litterId, personalLine, intakeId } });
	if (fosterId) {
		await tx.query(`INSERT INTO foster_care.foster_assignment (animal_id, person_id) VALUES ($1, $2)`, [id, fosterId]);
		await recordChange(tx, { actor, entity: 'animal', entityId: id, action: 'foster assigned', after: { personId: fosterId } });
	}
	return id;
}

export async function getNewAnimalForm({ database }: Resources, person: Person | null): Promise<AnimalForm> {
	requirePermission(person, 'add animal');
	return {
		fosters: can(person, 'choose foster') ? await listFosters(database) : null,
		litters: await listLitters(database),
		fields: { birth: 'unknown', ageUnit: 'weeks', foster: person.roles.includes('foster') ? person.id : noFoster }
	};
}

/** Adds an animal and assigns its foster, if it has one. The same form saved twice adds one animal. */
export async function addAnimal(
	{ database, settings }: Pick<Resources, 'database' | 'settings'>,
	person: Person | null,
	fields: AnimalFields
): Promise<string> {
	requirePermission(person, 'add animal');
	const requestKey = requireId(fields.requestKey ?? '');
	const { identity, personalLine, ...litter } = readFields(fields, dateIn(settings.organization.timeZone));

	const fosterId = await chooseFoster(database, person, fields.foster, 'Choose who is fostering this animal, or “No one yet”.');

	return transaction(database, async (tx) => {
		// The same form sent twice at once waits here, then finds the first one.
		await tx.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [requestKey]);
		const earlier = await tx.query(
			`SELECT animal_id, ${latestFoster.replaceAll('a.id', 'p.animal_id')} AS "fosterId"
			 FROM foster_care.foster_profile p WHERE request_key = $1`,
			[requestKey]
		);
		if (earlier.rows[0]) {
			requirePermission(person, 'change animal', earlier.rows[0]);
			return earlier.rows[0].animal_id as string;
		}

		return createAnimal(tx, person, { identity, personalLine, requestKey, fosterId, litterId: await resolveLitter(tx, person, litter) });
	});
}

export async function getEditForm(
	{ database, settings }: Resources,
	person: Person | null,
	animalId: string
): Promise<AnimalForm & { name: string }> {
	requirePermission(person, 'change animal', await findFostered(database, animalId));
	const { rows } = await database.query(
		`SELECT a.name, a.species, a.sex, a.markings, a.birth_date::text AS "birthDate", a.version,
			a.birth_date_estimated AS estimated, p.litter_id AS litter, p.personal_line AS "personalLine"
		 FROM platform.animal a JOIN foster_care.foster_profile p ON p.animal_id = a.id WHERE a.id = $1`,
		[animalId]
	);
	const row = rows[0];
	if (!row) throw new NotFoundError();
	const age: Age = row.birthDate
		? ageOn(row.birthDate, dateIn(settings.organization.timeZone))
		: { amount: NaN, unit: 'weeks' satisfies AgeUnit };
	return {
		name: row.name,
		fosters: null,
		litters: await listLitters(database),
		fields: {
			name: row.name,
			species: row.species ?? '',
			sex: row.sex ?? '',
			markings: row.markings ?? '',
			birth: !row.birthDate ? 'unknown' : row.estimated ? 'estimated' : 'exact',
			birthDate: row.estimated ? '' : (row.birthDate ?? ''),
			ageAmount: row.estimated ? String(age.amount) : '',
			ageUnit: row.estimated ? age.unit : 'weeks',
			litter: row.litter ?? '',
			personalLine: row.personalLine ?? '',
			version: String(row.version)
		}
	};
}

/** Saves an edit, unless someone else changed the animal after the form was opened. */
export async function editAnimal(
	{ database, settings }: Pick<Resources, 'database' | 'settings'>,
	person: Person | null,
	animalId: string,
	fields: AnimalFields
): Promise<void> {
	requirePermission(person, 'change animal', await findFostered(database, animalId));
	await transaction(database, async (tx) => {
		const current = await lockAnimal(tx, animalId);
		if (!current) throw new NotFoundError();
		// Checked again now that nobody else can change the record.
		requirePermission(person, 'change animal', await findFostered(tx, animalId));
		const { version, ...identityBefore } = current;
		const wanted = readFields(fields, dateIn(settings.organization.timeZone), identityBefore);
		if (String(version) !== fields.version) throw new ChangedElsewhereError();

		const profile = await tx.query(
			`SELECT litter_id AS "litterId", personal_line AS "personalLine" FROM foster_care.foster_profile WHERE animal_id = $1`,
			[animalId]
		);
		const litterId = await resolveLitter(tx, person, wanted);
		const before: Record<string, unknown> = { ...identityBefore, ...profile.rows[0] };
		const after: Record<string, unknown> = { ...wanted.identity, litterId, personalLine: wanted.personalLine };
		const changed = Object.keys(after).filter((key) => before[key] !== after[key]);
		if (changed.length === 0) return;

		await updateAnimal(tx, animalId, wanted.identity);
		await tx.query(`UPDATE foster_care.foster_profile SET litter_id = $2, personal_line = $3 WHERE animal_id = $1`, [
			animalId,
			litterId,
			wanted.personalLine
		]);
		const only = (values: Record<string, unknown>) => Object.fromEntries(changed.map((key) => [key, values[key]]));
		await recordChange(tx, {
			actor: { kind: 'person', personId: person.id },
			entity: 'animal',
			entityId: animalId,
			action: 'changed',
			before: only(before),
			after: only(after)
		});
	});
}

// ---------------------------------------------------------------------------
// The Animal Page

export interface AnimalPage {
	id: string;
	name: string;
	personalLine: string | null;
	/** Only what is known, such as the age and color */
	details: { label: string; value: string }[];
	litter: { name: string; mates: { id: string; name: string; photo: ShownPhoto | null }[] } | null;
	photo: ShownPhoto | null;
	/** Newest first */
	photos: PhotoTile[];
	/** False if neither a birthday nor an estimate is recorded. */
	ageKnown: boolean;
	/** How many removed photos can be restored. Always 0 for someone who can't restore them. */
	removed: number;
	/** A photo is still being prepared, so the page should look again soon. */
	preparing: boolean;
	canChange: boolean;
	/** The report it came from, if it came from an intake */
	intake: { id: string; when: string } | null;
	/** What an Administrator can do about its foster. Null for everyone else. */
	fosterChange: 'Assign a foster' | 'Change foster' | null;
}

export async function getAnimalPage(
	{ database, settings }: Resources,
	person: Person | null,
	animalId: string,
	now = new Date()
): Promise<AnimalPage> {
	requirePermission(person, 'view records');
	const { timeZone } = settings.organization;
	const { rows } = await database.query(
		`SELECT a.id, a.name, a.species, a.sex, a.markings, a.birth_date::text AS "birthDate",
			a.birth_date_estimated AS estimated, p.personal_line AS "personalLine", p.litter_id AS "litterId",
			l.name AS "litterName", ${latestFoster} AS "fosterId",
			(SELECT name FROM platform.person WHERE id = ${latestFoster}) AS "fosterName",
			(SELECT json_build_object('id', r.id, 'recordedAt', r.recorded_at) FROM foster_care.intake_animal i
			 JOIN foster_care.intake_report r ON r.id = i.intake_id WHERE i.animal_id = a.id) AS intake
		 FROM platform.animal a JOIN foster_care.foster_profile p ON p.animal_id = a.id
		 LEFT JOIN foster_care.litter l ON l.id = p.litter_id
		 WHERE a.id = $1`,
		[requireId(animalId)]
	);
	const row = rows[0];
	if (!row) throw new NotFoundError();
	const canChange = can(person, 'change photos', row);

	const mates = row.litterId
		? (
				await database.query(
					`SELECT a.id, a.name FROM foster_care.foster_profile p JOIN platform.animal a ON a.id = p.animal_id
					 WHERE p.litter_id = $1 AND a.id <> $2 ORDER BY a.created_at, a.id`,
					[row.litterId, animalId]
				)
			).rows
		: [];
	const shown = await displayPhotos(database, [animalId, ...mates.map((mate) => mate.id)], timeZone);
	const { photos, removed, preparing } = await photosOfAnimal(database, animalId, timeZone);

	const age = row.birthDate ? describeAge(row.birthDate, row.estimated, dateIn(timeZone, now)) : '';
	const details = [
		{ label: 'Kind', value: row.species && row.species !== 'other' && speciesNames[row.species as Species] },
		{ label: 'Age', value: age.charAt(0).toUpperCase() + age.slice(1) },
		{ label: 'Sex', value: row.sex && sexNames[row.sex as Sex] },
		{ label: 'Color or markings', value: row.markings },
		// An estimate is a rough age, so an exact-looking date would mislead.
		{ label: 'Birthday', value: row.birthDate && !row.estimated && describeDate(row.birthDate) },
		{ label: 'Litter', value: row.litterName },
		{ label: 'Foster', value: row.fosterId === person.id ? null : (row.fosterName ?? 'No foster yet') }
	].filter((detail) => detail.value);

	return {
		id: row.id,
		name: row.name,
		personalLine: row.personalLine,
		details,
		litter: mates.length
			? { name: row.litterName, mates: mates.map((mate) => ({ ...mate, photo: shown.get(mate.id) ?? null })) }
			: null,
		photo: shown.get(animalId) ?? null,
		photos,
		ageKnown: row.birthDate !== null,
		removed: canChange ? removed : 0,
		preparing,
		canChange,
		intake: row.intake && { id: row.intake.id, when: describeDate(dateIn(timeZone, new Date(row.intake.recordedAt))) },
		fosterChange: !can(person, 'choose foster') ? null : row.fosterId ? 'Change foster' : 'Assign a foster'
	};
}

/** What is newest for an animal */
export interface Newest {
	photo: Date | null;
	update: Date | null;
	/** The newest update has a weight. */
	weighed: boolean;
}

/** The short status on Home. Nothing here suggests that something is missing. */
export function shortStatus({ photo, update, weighed }: Newest, addedAt: Date, timeZone: string, now: Date): string {
	if (update && (!photo || update > photo)) return `${weighed ? 'Weighed' : 'Updated'} ${describeDayBriefly(update, timeZone, now)}`;
	const when = describeDayBriefly(photo ?? addedAt, timeZone, now);
	if (!photo) return `Added ${when}`;
	return when === 'today' || when === 'yesterday' ? `New photo ${when}` : `Photo from ${when}`;
}
