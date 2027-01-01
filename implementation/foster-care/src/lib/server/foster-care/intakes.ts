import { randomUUID } from 'node:crypto';
import {
	animalLimits,
	blankAnimal,
	descriptionLimit,
	mostAnimals,
	nameAnimals,
	readAge,
	reportLimits,
	type TypedAnimal,
	type TypedIntake,
	wholeDescription
} from '../../intake.ts';
import { type AnimalIdentity, sexes, species } from '../platform/animals.ts';
import { recordChange } from '../platform/change-history.ts';
import { transaction } from '../platform/database.ts';
import { birthDateFromAge, dateIn, describeDate, parseDate } from '../platform/dates.ts';
import type { Person } from '../platform/people.ts';
import { chooseFoster, createAnimal, latestFoster, listFosters, noFoster, type Resources, sexNames, speciesNames } from './animals.ts';
import { can, requirePermission } from './permissions.ts';
import { displayPhotos, type ShownPhoto } from './photos.ts';
import { InputError, NotFoundError, requireId } from './problems.ts';
import { addFirstNote, describeWhen } from './updates.ts';

type Store = Pick<Resources, 'database' | 'settings'>;

// ---------------------------------------------------------------------------
// The form

export interface IntakeForm {
	/** Who is adding it, from their account */
	recordedBy: string;
	/** Only an Administrator chooses. Null for everyone else. */
	fosters: { id: string; name: string }[] | null;
	species: [string, string][];
	sexes: [string, string][];
	fields: TypedIntake;
}

export async function getNewIntakeForm({ database }: Pick<Resources, 'database'>, person: Person | null): Promise<IntakeForm> {
	requirePermission(person, 'add intake');
	const fosters = can(person, 'choose foster') ? await listFosters(database) : null;
	const isMe = (foster: { id: string }) => foster.id === person.id;
	return {
		recordedBy: person.name,
		fosters: fosters && [...fosters.filter(isMe).map(({ id }) => ({ id, name: 'Me' })), ...fosters.filter((foster) => !isMe(foster))],
		species: Object.entries(speciesNames),
		sexes: Object.entries(sexNames),
		fields: {
			where: '', when: '', foundOn: '', notes: '', description: '', message: '', foster: noFoster,
			requestKey: randomUUID(), next: 2, animals: [blankAnimal(1)]
		}
	};
}

interface ReadAnimal {
	identity: AnimalIdentity;
	note: string | null;
}

/** Reads the whole form. The number after a field's name says which animal it belongs to. */
function readIntake(typed: TypedIntake, today: string) {
	const problems: Record<string, string> = {};
	const text = (value: string, key: string, most: number, lines = false) => {
		const read = lines ? value.replace(/\r\n?/g, '\n').trim() : value.trim().replace(/\s+/g, ' ');
		if ([...read].length > most) problems[key] = `Keep this to ${most.toLocaleString('en-US')} characters or fewer.`;
		return read || null;
	};

	let foundOn: string | null = null;
	if (typed.foundOn) {
		foundOn = parseDate(typed.foundOn) ?? null;
		if (!foundOn || foundOn < '1990') problems.foundOn = 'Enter the full date, or leave it blank.';
		else if (foundOn > today) problems.foundOn = "The date can't be in the future.";
	}
	const report = {
		where: text(typed.where, 'where', reportLimits.where),
		when: text(typed.when, 'when', reportLimits.when),
		foundOn,
		notes: text(typed.notes, 'notes', reportLimits.notes, true),
		description: text(wholeDescription(typed.description, typed.message), 'message', descriptionLimit, true)
	};

	if (typed.animals.length === 0) problems.form = 'Add at least one animal.';
	if (typed.animals.length > mostAnimals) problems.form = `One report can have up to ${mostAnimals} animals.`;
	const names = nameAnimals(typed.animals);
	const animals = typed.animals.map((animal, index): ReadAnimal => {
		const key = (name: string) => `${name}-${animal.number}`;
		const line = (name: 'age' | 'breed' | 'markings') => text(animal[name], key(name), animalLimits[name]);
		const lines = (name: 'condition' | 'behavior' | 'notes') => text(animal[name], key(name), animalLimits[name], true);
		const choice = <T extends string>(name: 'species' | 'sex', choices: readonly T[]) => {
			if (animal[name] !== '' && !choices.includes(animal[name] as T)) problems[key(name)] = 'Choose one from the list.';
			return (animal[name] || null) as T | null;
		};
		text(animal.name, key('name'), animalLimits.name);
		const words = line('age');
		const age = words && readAge(words);
		const parts = [
			// An amount becomes the birth date. Anything else is kept in the person's words.
			['Age', age ? null : words],
			['Breed', line('breed')],
			['Condition', lines('condition')],
			['Behavior', lines('behavior')],
			['Notes', lines('notes')]
		].filter(([, value]) => value);
		return {
			identity: {
				name: names[index] ?? '',
				species: choice('species', species),
				sex: choice('sex', sexes),
				markings: line('markings'),
				birthDate: age ? birthDateFromAge(age, foundOn ?? today) : null,
				birthDateEstimated: Boolean(age)
			},
			note: parts.map(([label, value]) => `${label}: ${value}`).join('\n') || null
		};
	});
	if (Object.keys(problems).length > 0) throw new InputError(problems);
	return { report, animals };
}

export interface SavedIntake {
	id: string;
	/** In the order of the form */
	animals: string[];
}

/** Saves the report and its animals together, or nothing. The same form saved twice adds one report. */
export async function addIntake({ database, settings }: Store, person: Person | null, typed: TypedIntake): Promise<SavedIntake> {
	requirePermission(person, 'add intake');
	const requestKey = requireId(typed.requestKey);
	const { report, animals } = readIntake(typed, dateIn(settings.organization.timeZone));
	const fosterId = await chooseFoster(database, person, typed.foster, 'Choose a foster, or “No one yet”.');

	return transaction(database, async (tx) => {
		// The same form sent twice at once waits here, then finds the first one.
		await tx.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [requestKey]);
		const earlier = await tx.query(
			`SELECT r.id, r.recorded_by AS "recordedBy",
				ARRAY(SELECT i.animal_id::text FROM foster_care.intake_animal i WHERE i.intake_id = r.id ORDER BY i.position) AS animals
			 FROM foster_care.intake_report r WHERE r.request_key = $1`,
			[requestKey]
		);
		if (earlier.rows[0]) {
			const { recordedBy, ...saved } = earlier.rows[0];
			if (recordedBy !== person.id) throw new NotFoundError();
			return saved as SavedIntake;
		}

		const { rows } = await tx.query(
			`INSERT INTO foster_care.intake_report (recorded_by, request_key, found_where, found_when, found_on, notes, description)
			 VALUES ($1, $2, $3, $4, $5::date, $6, $7) RETURNING id`,
			[person.id, requestKey, report.where, report.when, report.foundOn, report.notes, report.description]
		);
		const intakeId: string = rows[0].id;
		const ids: string[] = [];
		for (const { identity, note } of animals) {
			const id = await createAnimal(tx, person, { identity, litterId: null, personalLine: null, requestKey: randomUUID(), fosterId, intakeId });
			ids.push(id);
			await tx.query(`INSERT INTO foster_care.intake_animal (animal_id, intake_id, position) VALUES ($1, $2, $3)`, [id, intakeId, ids.length]);
			if (note) await addFirstNote(tx, person, id, note);
		}
		// The description is kept only in the report.
		await recordChange(tx, {
			actor: { kind: 'person', personId: person.id },
			entity: 'intake',
			entityId: intakeId,
			action: 'added',
			after: { animalIds: ids }
		});
		return { id: intakeId, animals: ids };
	});
}

// ---------------------------------------------------------------------------
// Saved reports

export interface IntakeSummary {
	id: string;
	when: string;
	recordedBy: string;
	where: string | null;
	/** In the order of the report, with the names they have now */
	animals: string[];
}

/** Newest first. Anyone signed in can view them, like animal records. */
export async function listIntakes({ database, settings }: Store, person: Person | null, now = new Date()): Promise<IntakeSummary[]> {
	requirePermission(person, 'view records');
	const { rows } = await database.query(
		`SELECT r.id, r.recorded_at AS "recordedAt", r.found_where AS "where", p.name AS "recordedBy",
			ARRAY(SELECT a.name FROM foster_care.intake_animal i JOIN platform.animal a ON a.id = i.animal_id
				WHERE i.intake_id = r.id ORDER BY i.position) AS animals
		 FROM foster_care.intake_report r JOIN platform.person p ON p.id = r.recorded_by
		 ORDER BY r.recorded_at DESC, r.id`
	);
	return rows.map(({ recordedAt, ...row }) => ({ ...row, when: describeWhen(recordedAt, settings.organization.timeZone, now) }));
}

export interface IntakePage {
	id: string;
	when: string;
	recordedBy: string;
	/** Only what was reported */
	details: { label: string; value: string }[];
	notes: string | null;
	description: string | null;
	animals: { id: string; name: string; photo: ShownPhoto | null; foster: string }[];
	canAdd: boolean;
}

export async function getIntakePage({ database, settings }: Store, person: Person | null, intakeId: string, now = new Date()): Promise<IntakePage> {
	requirePermission(person, 'view records');
	const { timeZone } = settings.organization;
	const { rows } = await database.query(
		`SELECT r.recorded_at AS "recordedAt", r.found_where AS "where", r.found_when AS "when", r.found_on::text AS "foundOn",
			r.notes, r.description, p.name AS "recordedBy"
		 FROM foster_care.intake_report r JOIN platform.person p ON p.id = r.recorded_by WHERE r.id = $1`,
		[requireId(intakeId)]
	);
	const row = rows[0];
	if (!row) throw new NotFoundError();
	const animals = await database.query(
		`SELECT a.id, a.name, (SELECT name FROM platform.person WHERE id = ${latestFoster}) AS foster
		 FROM foster_care.intake_animal i JOIN platform.animal a ON a.id = i.animal_id WHERE i.intake_id = $1 ORDER BY i.position`,
		[intakeId]
	);
	const photos = await displayPhotos(database, animals.rows.map((animal) => animal.id), timeZone);
	return {
		id: intakeId,
		when: describeWhen(row.recordedAt, timeZone, now),
		recordedBy: row.recordedBy,
		details: [
			{ label: 'Where', value: row.where },
			{ label: 'When', value: row.when },
			{ label: 'Date found', value: row.foundOn && describeDate(row.foundOn) }
		].filter((detail) => detail.value),
		notes: row.notes,
		description: row.description,
		animals: animals.rows.map(({ id, name, foster }) => ({ id, name, photo: photos.get(id) ?? null, foster: foster ? `With ${foster}` : 'No foster yet' })),
		canAdd: can(person, 'add intake')
	};
}

/** Without scripts, a button adds or removes an animal and the page comes back with everything that was typed. */
export function changeAnimals(person: Person | null, typed: TypedIntake, change: string): TypedIntake {
	requirePermission(person, 'add intake');
	if (change === 'add' && typed.animals.length < mostAnimals) {
		return { ...typed, next: typed.next + 1, animals: [...typed.animals, blankAnimal(typed.next)] };
	}
	const without = typed.animals.filter((animal: TypedAnimal) => change !== `remove-${animal.number}`);
	return without.length ? { ...typed, animals: without } : typed;
}
