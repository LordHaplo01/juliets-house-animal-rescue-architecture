import type { Pool } from 'pg';
import { describeWeight, describeWeightChange, gramsInOunce } from '../../weight.ts';
import { type Change, recordChange } from '../platform/change-history.ts';
import { type Transaction, transaction } from '../platform/database.ts';
import { dateIn, describeDay, describeDayBriefly, describeTime, parseLocalTime, writeLocalTime } from '../platform/dates.ts';
import type { Person } from '../platform/people.ts';
import type { Settings } from '../platform/settings.ts';
import { findFostered, latestFoster, type Resources } from './animals.ts';
import { type IssueName, issuesOf, issuesToChoose, setIssuesOfUpdate, takeAwayLinks } from './issue-links.ts';
import { type Contact, type Metric, metricIds, metricsFor } from './metrics.ts';
import { can, requirePermission } from './permissions.ts';
import { displayPhotos, photosOfUpdate, type PhotoTile, type ShownPhoto } from './photos.ts';
import { ChangedElsewhereError, InputError, NotFoundError, requireId } from './problems.ts';

type Store = Pick<Resources, 'database' | 'settings'>;

/** One recorded value or choice, as it is stored. */
export interface Entry {
	metric: string;
	value: number | null;
	choice: string | null;
	words: string | null;
	asEntered: string | null;
	label: string;
	urgent: boolean;
}

/** A metric and what was recorded for it, in words. */
export interface Line {
	metric: string;
	label: string;
	text: string;
	urgent: boolean;
}

/** Updates that count. A removed one is hidden, and a moved one counts for the other animal. */
export const visibleUpdate = 'u.removed_at IS NULL AND u.moved_to IS NULL';

/** The entries of the update that a query calls "u". */
export const entriesOf = `(SELECT coalesce(json_agg(json_build_object('metric', m.metric, 'value', m.value, 'choice', m.choice, 'words', m.words,
	'asEntered', m.as_entered, 'label', m.label_at_entry, 'urgent', m.urgent_at_entry) ORDER BY m.metric, m.choice), '[]'::json)
	FROM foster_care.metric_entry m WHERE m.update_id = u.id)`;

const newestFirst = 'u.occurred_at DESC, u.recorded_at DESC, u.id';

function describeNumber(metric: string, value: number, { units }: Settings['organization']): string {
	if (metric === 'weight') return describeWeight(value, units.weight);
	const fahrenheit = units.temperature === 'fahrenheit';
	return `${Math.round((fahrenheit ? value * 1.8 + 32 : value) * 10) / 10} ${fahrenheit ? '°F' : '°C'}`;
}

export function describeEntries(entries: Entry[], settings: Settings): Line[] {
	return metricsFor(settings).flatMap((metric) => {
		const own = entries.filter((entry) => entry.metric === metric.id);
		if (own.length === 0) return [];
		const place = (entry: Entry) => metric.choices.findIndex((choice) => choice.id === entry.choice);
		const words = own
			.sort((one, other) => place(one) - place(other))
			// The label from that day, even if settings have changed since.
			.map((entry) => (entry.value === null ? (entry.words ?? entry.label) : describeNumber(metric.id, entry.value, settings.organization)));
		return [{ metric: metric.id, label: metric.label, text: words.join(', '), urgent: own.some((entry) => entry.urgent) }];
	});
}

/** Starts a word in the middle of a sentence. Something like "KMR" stays as it is. */
const lower = (words: string) => (/^\p{Lu}\p{Ll}/u.test(words) ? words.charAt(0).toLowerCase() + words.slice(1) : words);

/** The same results in a few words: "ate well, playful, eyes and nose clear". */
export function summarize(entries: Entry[], settings: Settings): string {
	return describeEntries(entries, settings)
		.map(({ metric, label, text }) => {
			if (metric === 'medication') return `${lower(label)}: ${text}`;
			const words = text.split(', ').map(lower).join(' and ');
			// These say enough without their label, except "normal".
			const clear = metric === 'eating' || (metric === 'energy' && !entries.some((entry) => entry.choice === 'normal'));
			return clear ? words : `${lower(label)} ${words}`;
		})
		.join(', ');
}

export const describeWhen = (moment: Date, timeZone: string, now: Date) => `${describeDay(moment, timeZone, now)}, ${describeTime(moment, timeZone)}`;

// ---------------------------------------------------------------------------
// Reading what a person typed

/** The form's text, exactly as typed, so it can be shown again. Choices can have several values. */
export type UpdateFields = Record<string, string[]>;

export const updateFieldNames = [
	...metricIds,
	'weightUnit',
	'pounds',
	'ounces',
	'grams',
	'temperatureUnit',
	'note',
	'when',
	'occurred',
	'confirmed',
	// Which health issues it is about. The second says that the form offered them.
	'issue',
	'issueChoices',
	'requestKey',
	'version'
];

const wordsLimit = 500;
const noteLimit = 2000;
const one = (fields: UpdateFields, name: string) => fields[name]?.[0]?.trim() ?? '';
const rounded = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places;

/** Reads "14.5" or "1,250". Some phones offer only a comma for the decimal point, so "14,5" works too. */
function readNumber(typed: string): number | undefined {
	const plain = typed.replace(/^(-?\d{1,3}),(\d{3})(?=\.|$)/, '$1$2').replace(',', '.');
	return /^-?(\d{1,6}(\.\d{0,4})?|\.\d{1,4})$/.test(plain) ? Number(plain) : undefined;
}

type Problems = Record<string, string>;

function readWeight(fields: UpdateFields, problems: Problems): Pick<Entry, 'value' | 'asEntered'> | undefined {
	let value: number;
	let asEntered: string;
	if (one(fields, 'weightUnit') === 'grams') {
		const typed = one(fields, 'grams');
		if (typed === '') return undefined;
		const grams = readNumber(typed);
		if (grams === undefined) return void (problems.weight = 'Enter the weight as a number, such as 992.');
		value = rounded(grams, 1);
		asEntered = `${value} g`;
	} else {
		const typed = { pounds: one(fields, 'pounds'), ounces: one(fields, 'ounces') };
		if (typed.pounds === '' && typed.ounces === '') return undefined;
		const pounds = readNumber(typed.pounds || '0');
		const ounces = readNumber(typed.ounces || '0');
		if (pounds === undefined || ounces === undefined || pounds < 0 || ounces < 0) {
			return void (problems.weight = 'Enter pounds and ounces as numbers, such as 2 and 3.5.');
		}
		// Ounces are kept to one decimal.
		value = rounded(rounded(pounds * 16 + ounces, 1) * gramsInOunce, 4);
		asEntered = [typed.pounds && `${pounds} lb`, typed.ounces && `${rounded(ounces, 1)} oz`].filter(Boolean).join(' ');
	}
	if (value <= 0) return void (problems.weight = 'Enter a weight above zero, or leave it blank.');
	return { value, asEntered };
}

function readTemperature(fields: UpdateFields, problems: Problems): Pick<Entry, 'value' | 'asEntered'> | undefined {
	const typed = one(fields, 'temperature');
	if (typed === '') return undefined;
	const number = readNumber(typed);
	if (number === undefined) return void (problems.temperature = 'Enter the temperature as a number, such as 101.5.');
	const celsius = one(fields, 'temperatureUnit') === 'celsius';
	return { value: rounded(celsius ? number : (number - 32) / 1.8, 4), asEntered: `${number} ${celsius ? '°C' : '°F'}` };
}

interface Reading {
	entries: Entry[];
	note: string | null;
	occurredAt: Date;
}

/** Reads the whole form. Only something that can't be stored is a problem. */
function readUpdate(fields: UpdateFields, settings: Settings, now: Date, before?: Reading & { recordedAt: Date }): Reading {
	const problems: Problems = {};
	const entries: Entry[] = [];
	const { timeZone } = settings.organization;
	const blank = { value: null, choice: null, words: null, asEntered: null, urgent: false };

	for (const metric of metricsFor(settings)) {
		if (metric.kind === 'weight' || metric.kind === 'temperature') {
			const read = metric.kind === 'weight' ? readWeight(fields, problems) : readTemperature(fields, problems);
			if (read) entries.push({ ...blank, ...read, metric: metric.id, label: metric.label });
		} else if (metric.kind === 'words') {
			const words = one(fields, metric.id).replace(/\s+/g, ' ');
			if ([...words].length > wordsLimit) problems[metric.id] = `Keep this to ${wordsLimit} characters or fewer.`;
			else if (words) entries.push({ ...blank, words, metric: metric.id, label: metric.label });
		} else {
			const chosen = [...new Set(fields[metric.id] ?? [])].filter(Boolean);
			for (const id of chosen) {
				const choice = metric.choices.find((item) => item.id === id);
				const earlier = before?.entries.find((entry) => entry.metric === metric.id && entry.choice === id);
				if (!choice || (choice.retired && !earlier)) problems[metric.id] = 'Choose from the list.';
				else if (metric.one && chosen.length > 1) problems[metric.id] = 'Choose only one.';
				else if (choice.alone && chosen.length > 1) problems[metric.id] = `“${choice.label}” can't be combined with another choice.`;
				// A choice that was already recorded keeps the label and meaning it had then.
				else entries.push(earlier ?? { ...blank, choice: id, metric: metric.id, label: choice.label, urgent: choice.contact !== null });
			}
		}
	}

	const note = (fields.note?.[0] ?? '').replace(/\r\n?/g, '\n').trim() || null;
	if (note && [...note].length > noteLimit) problems.note = `Keep the note to ${noteLimit} characters or fewer.`;

	let occurredAt = now;
	const typed = one(fields, 'occurred');
	if (before && typed === writeLocalTime(before.occurredAt, timeZone)) {
		occurredAt = before.occurredAt;
	} else if (before || one(fields, 'when') === 'other') {
		const moment = parseLocalTime(typed, timeZone);
		// The clock on a phone can be a little ahead.
		const latest = Math.min(now.getTime(), before?.recordedAt.getTime() ?? Infinity);
		if (!moment || moment.getTime() < Date.UTC(1990, 0)) problems.occurred = 'Enter the full date and time.';
		else if (moment.getTime() - latest > 5 * 60_000) {
			problems.occurred =
				before && moment <= now
					? `This was saved ${describeWhen(before.recordedAt, timeZone, now).replace(/^(Today|Yesterday)/, (day) => day.toLowerCase())}, so it can't have happened later than that.`
					: "The time can't be in the future.";
		} else occurredAt = new Date(Math.min(moment.getTime(), latest));
	}
	if (Object.keys(problems).length > 0) throw new InputError(problems);
	return { entries, note, occurredAt };
}

// ---------------------------------------------------------------------------
// "Is this right?"

export interface Question {
	metric: string;
	label: string;
	entered: string;
	/** The last value, how long ago, and how different it is. */
	last: string;
}

/** Something looks like a typing error. Nothing is saved until the person answers, and they can always save it. */
export class QuestionError extends Error {
	override name = 'QuestionError';
	readonly questions: Question[];
	/** Sent back with "Save it anyway". It covers only these values, so a different mistake is asked about again. */
	readonly confirmation: string;

	constructor(questions: Question[], confirmation: string) {
		super('Something looks like a typing error.');
		this.questions = questions;
		this.confirmation = confirmation;
	}
}

async function askAboutTypingErrors(
	tx: Transaction,
	settings: Settings,
	animalId: string,
	wanted: Reading,
	fields: UpdateFields,
	now: Date,
	before?: { id: string; entries: Entry[] }
): Promise<void> {
	const questions: Question[] = [];
	const values: string[] = [];
	for (const metric of metricsFor(settings)) {
		const value = wanted.entries.find((entry) => entry.metric === metric.id)?.value ?? null;
		// A value that was already saved is not questioned again.
		if (value === null || before?.entries.some((entry) => entry.metric === metric.id && entry.value === value)) continue;
		const { rows } = await tx.query(
			`SELECT m.value, u.occurred_at AS "occurredAt" FROM foster_care.metric_entry m JOIN foster_care.care_update u ON u.id = m.update_id
			 WHERE m.animal_id = $1 AND m.metric = $2 AND ${visibleUpdate} AND u.occurred_at <= $3 AND u.id IS DISTINCT FROM $4::uuid
			 ORDER BY ${newestFirst} LIMIT 1`,
			[animalId, metric.id, wanted.occurredAt, before?.id ?? null]
		);
		const last = rows[0] && Number(rows[0].value);
		const different = metric.kind === 'weight' && last !== undefined && Math.abs(value / last - 1) * 100 >= metric.askAtChange;
		if (value >= metric.lowest && value <= metric.highest && !different) continue;

		const { organization } = settings;
		questions.push({
			metric: metric.id,
			label: metric.label,
			entered: describeNumber(metric.id, value, organization),
			last:
				last === undefined
					? 'There is no earlier one to compare with.'
					: `The last one was ${describeNumber(metric.id, last, organization)}, ${describeDayBriefly(rows[0].occurredAt, organization.timeZone, now)}` +
						(metric.kind === 'weight' ? ` (${describeWeightChange(last, value, organization.units.weight)}).` : '.')
		});
		values.push(`${metric.id}=${value}`);
	}
	const confirmation = values.join(' ');
	if (questions.length > 0 && one(fields, 'confirmed') !== confirmation) throw new QuestionError(questions, confirmation);
}

// ---------------------------------------------------------------------------
// Saving

/** What the change history keeps, so an earlier version can be shown later. */
const snapshot = (animalId: string, { entries, note, occurredAt }: Reading) => ({ animalId, occurredAt, note, entries });

async function insertEntries(tx: Transaction, updateId: string, animalId: string, entries: Entry[]): Promise<void> {
	for (const { metric, value, choice, words, asEntered, label, urgent } of entries) {
		await tx.query(
			`INSERT INTO foster_care.metric_entry (update_id, animal_id, metric, value, choice, words, as_entered, label_at_entry, urgent_at_entry)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
			[updateId, animalId, metric, value, choice, words, asEntered, label, urgent]
		);
	}
}

/** Adds the note that an intake starts an animal's history with, in the intake's own transaction. */
export async function addFirstNote(tx: Transaction, person: Person, animalId: string, note: string): Promise<void> {
	const { rows } = await tx.query(
		`INSERT INTO foster_care.care_update (animal_id, recorded_by, request_key, occurred_at, note)
		 VALUES ($1, $2, gen_random_uuid(), now(), $3) RETURNING id, occurred_at AS "occurredAt"`,
		[animalId, person.id, note]
	);
	await recordChange(tx, {
		actor: { kind: 'person', personId: person.id },
		entity: 'update',
		entityId: rows[0].id,
		action: 'added',
		after: snapshot(animalId, { entries: [], note, occurredAt: rows[0].occurredAt })
	});
}

export async function requireCanChangeUpdates({ database }: Pick<Resources, 'database'>, person: Person | null, animalId: string) {
	requirePermission(person, 'change updates', await findFostered(database, animalId));
}

/** Saves an update. The same form saved twice, such as after a lost connection, adds one. */
export async function addUpdate(
	{ database, settings }: Store,
	person: Person | null,
	animalId: string,
	fields: UpdateFields,
	{ now = new Date(), withPhotos = false } = {}
): Promise<string> {
	requirePermission(person, 'change updates', await findFostered(database, animalId));
	const requestKey = requireId(one(fields, 'requestKey'));
	const wanted = readUpdate(fields, settings, now);
	if (wanted.entries.length === 0 && !wanted.note && !withPhotos) {
		throw new InputError({ form: "Nothing is filled in yet. Add anything you like, and leave the rest blank." });
	}
	return transaction(database, async (tx) => {
		// The same form sent twice at once waits here, then finds the first one.
		await tx.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [requestKey]);
		const earlier = await tx.query(`SELECT id, animal_id AS "animalId" FROM foster_care.care_update WHERE request_key = $1`, [requestKey]);
		if (earlier.rows[0]) {
			if (earlier.rows[0].animalId !== animalId) throw new NotFoundError();
			return earlier.rows[0].id as string;
		}
		await askAboutTypingErrors(tx, settings, animalId, wanted, fields, now);
		const { rows } = await tx.query(
			`INSERT INTO foster_care.care_update (animal_id, recorded_by, request_key, occurred_at, note) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
			[animalId, person.id, requestKey, wanted.occurredAt, wanted.note]
		);
		const id: string = rows[0].id;
		await insertEntries(tx, id, animalId, wanted.entries);
		await recordChange(tx, {
			actor: { kind: 'person', personId: person.id },
			entity: 'update',
			entityId: id,
			action: 'added',
			after: snapshot(animalId, wanted)
		});
		await setIssuesOfUpdate(tx, person, animalId, id, (fields.issue ?? []).filter(Boolean));
		return id;
	});
}

interface Saved extends Reading {
	id: string;
	recordedAt: Date;
	recordedBy: string;
	version: number;
	removed: boolean;
	movedTo: { animalId: string; updateId: string } | null;
}

/** Finds one of this animal's updates. */
async function findUpdate(database: Pool | Transaction, animalId: string, updateId: string): Promise<Saved> {
	const { rows } = await database.query(
		`SELECT u.id, u.occurred_at AS "occurredAt", u.recorded_at AS "recordedAt", u.recorded_by AS "recordedBy", u.version, u.note,
			u.removed_at IS NOT NULL AS removed, ${entriesOf} AS entries,
			(SELECT json_build_object('animalId', n.animal_id, 'updateId', n.id) FROM foster_care.care_update n WHERE n.id = u.moved_to) AS "movedTo"
		 FROM foster_care.care_update u WHERE u.id = $1 AND u.animal_id = $2`,
		[requireId(updateId), requireId(animalId)]
	);
	if (!rows[0]) throw new NotFoundError();
	return rows[0];
}

/** Holds the update until the transaction ends, so two changes can't cross. Then checks again that the person can change it. */
async function holdUpdate(tx: Transaction, person: Person | null, animalId: string, updateId: string): Promise<Saved> {
	await tx.query(`SELECT FROM foster_care.care_update WHERE id = $1 FOR UPDATE`, [requireId(updateId)]);
	const saved = await findUpdate(tx, animalId, updateId);
	requirePermission(person, 'change updates', await findFostered(tx, animalId));
	return saved;
}

/** Saves a correction and keeps the earlier version in the change history. */
export async function correctUpdate(
	{ database, settings }: Store,
	person: Person | null,
	animalId: string,
	updateId: string,
	fields: UpdateFields,
	{ now = new Date(), withPhotos = false } = {}
): Promise<void> {
	requirePermission(person, 'change updates', await findFostered(database, animalId));
	await transaction(database, async (tx) => {
		const before = await holdUpdate(tx, person, animalId, updateId);
		const wanted = readUpdate(fields, settings, now, before);
		if (before.removed || before.movedTo) throw new ChangedElsewhereError();
		const [old, next] = [snapshot(animalId, before), snapshot(animalId, wanted)];
		const same = sameContents(before, wanted);
		if (String(before.version) !== one(fields, 'version')) {
			// The same correction sent again after a lost connection is already saved.
			if (same) return;
			throw new ChangedElsewhereError();
		}
		// A link is not part of the update itself, so changing one doesn't mark it as edited.
		if (one(fields, 'issueChoices')) {
			await setIssuesOfUpdate(tx, person!, animalId, updateId, (fields.issue ?? []).filter(Boolean));
		}
		if (same) return;
		if (wanted.entries.length === 0 && !wanted.note && !withPhotos) {
			const { rowCount } = await tx.query(`SELECT FROM foster_care.update_photo WHERE update_id = $1 AND removed_at IS NULL LIMIT 1`, [updateId]);
			if (!rowCount) throw new InputError({ form: 'Nothing would be left. To take this update away, use “Remove this update” below.' });
		}
		await askAboutTypingErrors(tx, settings, animalId, wanted, fields, now, before);
		await tx.query(`UPDATE foster_care.care_update SET occurred_at = $2, note = $3, version = version + 1 WHERE id = $1`, [
			updateId,
			wanted.occurredAt,
			wanted.note
		]);
		await tx.query(`DELETE FROM foster_care.metric_entry WHERE update_id = $1`, [updateId]);
		await insertEntries(tx, updateId, animalId, wanted.entries);
		await recordChange(tx, {
			actor: { kind: 'person', personId: person!.id },
			entity: 'update',
			entityId: updateId,
			action: 'corrected',
			before: old,
			after: next
		});
	});
}

function sameContents(one: Reading, other: Reading): boolean {
	const list = ({ entries }: Reading) =>
		entries.map(({ metric, value, choice, words, asEntered }) => JSON.stringify([metric, value, choice, words, asEntered])).sort().join();
	return one.note === other.note && one.occurredAt.getTime() === other.occurredAt.getTime() && list(one) === list(other);
}

/** Hides an update or brings it back. Its photos are separate and stay. Doing it twice changes nothing. */
export async function removeOrRestoreUpdate(
	{ database }: Pick<Resources, 'database'>,
	person: Person | null,
	animalId: string,
	updateId: string,
	change: 'remove' | 'restore'
): Promise<void> {
	requirePermission(person, 'change updates', await findFostered(database, animalId));
	await transaction(database, async (tx) => {
		const saved = await holdUpdate(tx, person, animalId, updateId);
		if (saved.movedTo) throw new ChangedElsewhereError();
		if (saved.removed === (change === 'remove')) return;
		await tx.query(
			change === 'remove'
				? `UPDATE foster_care.care_update SET removed_at = now(), removed_by = $2 WHERE id = $1`
				: `UPDATE foster_care.care_update SET removed_at = NULL, removed_by = NULL WHERE id = $1 AND $2::uuid IS NOT NULL`,
			[updateId, person!.id]
		);
		await recordChange(tx, {
			actor: { kind: 'person', personId: person!.id },
			entity: 'update',
			entityId: updateId,
			action: change === 'remove' ? 'removed' : 'restored'
		});
	});
}

/**
 * Moves an update to the animal it belongs to, with its values, note, time, photos, and
 * who recorded it. It is saved again there, and the first copy stays, hidden. Returns
 * the new update.
 */
export async function moveUpdate(
	{ database }: Pick<Resources, 'database'>,
	person: Person | null,
	animalId: string,
	updateId: string,
	toAnimalId: string,
	version: string
): Promise<string> {
	requirePermission(person, 'change updates', await findFostered(database, animalId));
	requirePermission(person, 'change updates', await findFostered(database, toAnimalId));
	if (animalId === toAnimalId) throw new InputError({ to: 'Choose another animal.' });
	return transaction(database, async (tx) => {
		// Changes to one animal's photos happen one after another. The order prevents two moves from waiting on each other.
		await tx.query(`SELECT FROM foster_care.foster_profile WHERE animal_id = ANY($1::uuid[]) ORDER BY animal_id FOR UPDATE`, [[animalId, toAnimalId]]);
		const saved = await holdUpdate(tx, person, animalId, updateId);
		requirePermission(person, 'change updates', await findFostered(tx, toAnimalId));
		// Sent again after a lost connection.
		if (saved.movedTo?.animalId === toAnimalId) return saved.movedTo.updateId;
		if (saved.movedTo || saved.removed || String(saved.version) !== version) throw new ChangedElsewhereError();

		const { rows } = await tx.query(
			`INSERT INTO foster_care.care_update (animal_id, recorded_by, request_key, occurred_at, recorded_at, version, note)
			 SELECT $2, recorded_by, gen_random_uuid(), occurred_at, recorded_at, version, note FROM foster_care.care_update WHERE id = $1 RETURNING id`,
			[updateId, toAnimalId]
		);
		const id: string = rows[0].id;
		await insertEntries(tx, id, toAnimalId, saved.entries);
		await takeAwayLinks(tx, person!, animalId, updateId);
		const record = (change: Omit<Change, 'actor'>) => recordChange(tx, { actor: { kind: 'person', personId: person!.id }, ...change });

		const pinned = await tx.query(
			`UPDATE foster_care.foster_profile p SET pinned_photo_id = NULL FROM foster_care.update_photo ph
			 WHERE p.animal_id = $2 AND ph.id = p.pinned_photo_id AND ph.update_id = $1 RETURNING ph.id`,
			[updateId, animalId]
		);
		for (const photo of pinned.rows) {
			await record({
				entity: 'animal',
				entityId: animalId,
				action: 'photo unpinned',
				before: { pinnedPhotoId: photo.id },
				after: { pinnedPhotoId: null }
			});
		}
		const photos = await tx.query(`UPDATE foster_care.update_photo SET update_id = $2, animal_id = $3 WHERE update_id = $1 RETURNING id`, [
			updateId,
			id,
			toAnimalId
		]);
		for (const photo of photos.rows) {
			await record({ entity: 'photo', entityId: photo.id, action: 'moved', before: { animalId }, after: { animalId: toAnimalId } });
		}
		await tx.query(`UPDATE foster_care.care_update SET moved_to = $2, moved_at = now(), moved_by = $3 WHERE id = $1`, [updateId, id, person!.id]);
		await record({ entity: 'update', entityId: updateId, action: 'moved to another animal', after: { animalId: toAnimalId, updateId: id } });
		await record({ entity: 'update', entityId: id, action: 'moved from another animal', before: { animalId, updateId }, after: snapshot(toAnimalId, saved) });
		return id;
	});
}

// ---------------------------------------------------------------------------
// The form

/** A metric as the form needs it. */
export interface FormMetric extends Pick<Metric, 'id' | 'label' | 'kind' | 'first' | 'one'> {
	choices: { id: string; label: string; alone: boolean; contact: Contact | null }[];
}

export interface UpdateForm {
	animal: { id: string; name: string; photo: ShownPhoto | null };
	metrics: FormMetric[];
	fields: UpdateFields;
	/** Photos that already belong to the update. */
	photos: PhotoTile[];
	/** Health issues it can be about */
	issues: IssueName[];
}

async function findAnimal(database: Pool, animalId: string, timeZone: string): Promise<UpdateForm['animal']> {
	const { rows } = await database.query(`SELECT id, name FROM platform.animal WHERE id = $1`, [requireId(animalId)]);
	if (!rows[0]) throw new NotFoundError();
	return { ...rows[0], photo: (await displayPhotos(database, [animalId], timeZone)).get(animalId) ?? null };
}

function formMetrics(settings: Settings, entries: Entry[]): FormMetric[] {
	const recorded = (metric: string, choice: string) => entries.some((entry) => entry.metric === metric && entry.choice === choice);
	return metricsFor(settings).map(({ id, label, kind, first, one, choices }) => ({
		id,
		label,
		kind,
		first,
		one,
		choices: choices
			.filter((choice) => !choice.retired || recorded(id, choice.id))
			.map((choice) => ({ id: choice.id, label: choice.label, alone: choice.alone, contact: choice.contact }))
	}));
}

const startingUnits = ({ units }: Settings['organization']): UpdateFields => ({
	weightUnit: [units.weight],
	temperatureUnit: [units.temperature]
});

export async function getNewUpdateForm({ database, settings }: Store, person: Person | null, animalId: string, now = new Date()): Promise<UpdateForm> {
	requirePermission(person, 'change updates', await findFostered(database, animalId));
	const { timeZone } = settings.organization;
	return {
		animal: await findAnimal(database, animalId, timeZone),
		metrics: formMetrics(settings, []),
		fields: { ...startingUnits(settings.organization), when: ['now'], occurred: [writeLocalTime(now, timeZone)] },
		photos: [],
		issues: await issuesToChoose(database, animalId)
	};
}

/** Fills the form with what is saved, in the unit that was typed. */
export async function getCorrectionForm({ database, settings }: Store, person: Person | null, animalId: string, updateId: string): Promise<UpdateForm> {
	requirePermission(person, 'change updates', await findFostered(database, animalId));
	const saved = await findUpdate(database, animalId, updateId);
	if (saved.removed || saved.movedTo) throw new NotFoundError();
	const { timeZone } = settings.organization;
	const issues = await issuesToChoose(database, animalId, updateId);
	const fields: UpdateFields = {
		...startingUnits(settings.organization),
		issue: issues.filter((issue) => issue.linked).map((issue) => issue.id),
		occurred: [writeLocalTime(saved.occurredAt, timeZone)],
		note: [saved.note ?? ''],
		version: [String(saved.version)]
	};
	for (const { metric, choice, words, asEntered } of saved.entries) {
		if (metric === 'weight') {
			const [, pounds] = /([\d.]+) lb/.exec(asEntered ?? '') ?? [];
			const [, ounces] = /([\d.]+) oz/.exec(asEntered ?? '') ?? [];
			const [, grams] = /([\d.]+) g/.exec(asEntered ?? '') ?? [];
			Object.assign(fields, { weightUnit: [grams ? 'grams' : 'pounds'], pounds: [pounds ?? ''], ounces: [ounces ?? ''], grams: [grams ?? ''] });
		} else if (metric === 'temperature') {
			const [number = '', unit] = (asEntered ?? '').split(' ');
			Object.assign(fields, { temperature: [number], temperatureUnit: [unit === '°C' ? 'celsius' : 'fahrenheit'] });
		} else {
			(fields[metric] ??= []).push(choice ?? words ?? '');
		}
	}
	return {
		animal: await findAnimal(database, animalId, timeZone),
		metrics: formMetrics(settings, saved.entries),
		fields,
		photos: await photosOfUpdate(database, updateId, timeZone),
		issues
	};
}

// ---------------------------------------------------------------------------
// The Animal Page

export const historyFilters = { all: 'Everything', weight: 'Weight', health: 'Health', medication: 'Medication', notes: 'Notes' } as const;
export type HistoryFilter = keyof typeof historyFilters;

const filterRule: Record<HistoryFilter, string> = {
	all: `(u.note IS NOT NULL OR EXISTS (SELECT FROM foster_care.metric_entry m WHERE m.update_id = u.id))`,
	weight: `EXISTS (SELECT FROM foster_care.metric_entry m WHERE m.update_id = u.id AND m.metric = 'weight')`,
	health: `EXISTS (SELECT FROM foster_care.metric_entry m WHERE m.update_id = u.id AND m.metric NOT IN ('weight', 'medication'))`,
	medication: `EXISTS (SELECT FROM foster_care.metric_entry m WHERE m.update_id = u.id AND m.metric = 'medication')`,
	notes: `u.note IS NOT NULL`
};

export interface HistoryItem {
	id: string;
	time: string;
	lines: Line[];
	/** The lines in a few words */
	summary: string;
	note: string | null;
	edited: boolean;
	/** The health issues it is about */
	issues: IssueName[];
	movedFrom: { id: string; name: string } | null;
	/** Only this line is shown for an update that now belongs to another animal. */
	movedTo: { id: string; name: string; when: string; by: string } | null;
}

export interface CareRecord {
	/** Every metric, with its latest value and the day, or null if it was never recorded. */
	latest: {
		id: string;
		label: string;
		text: string | null;
		when: string | null;
		/** Recorded today, in the organization's time zone */
		today: boolean;
		urgent: boolean;
		/** One choice that is clearly ordinary. It describes what was recorded, not how the animal is. */
		ordinary: boolean;
	}[];
	/** When the newest result from today was recorded, apart from weight, which is shown by itself */
	todayAt: string | null;
	days: { label: string; items: HistoryItem[] }[];
	filter: HistoryFilter;
	/** Whether there is any history, whatever the filter. */
	any: boolean;
	/** There is more than is shown. */
	more: boolean;
	removed: number;
	canChange: boolean;
}

const shortHistory = 50;

export async function getCareRecord(
	{ database, settings }: Store,
	person: Person | null,
	animalId: string,
	{ filter = 'all', whole = false, now = new Date() }: { filter?: HistoryFilter; whole?: boolean; now?: Date } = {}
): Promise<CareRecord> {
	requirePermission(person, 'view records');
	const canChange = can(person, 'change updates', await findFostered(database, animalId));
	const { timeZone } = settings.organization;

	const newest = await database.query(
		`SELECT m.metric, m."occurredAt", json_agg(json_build_object('metric', m.metric, 'value', m.value, 'choice', m.choice, 'words', m.words,
			'asEntered', m.as_entered, 'label', m.label_at_entry, 'urgent', m.urgent_at_entry)) AS entries
		 FROM (SELECT m.*, u.occurred_at AS "occurredAt", rank() OVER (PARTITION BY m.metric ORDER BY ${newestFirst}) AS place
			FROM foster_care.metric_entry m JOIN foster_care.care_update u ON u.id = m.update_id WHERE m.animal_id = $1 AND ${visibleUpdate}) m
		 WHERE m.place = 1 GROUP BY m.metric, m."occurredAt"`,
		[animalId]
	);
	const isToday = (moment: Date) => dateIn(timeZone, moment) === dateIn(timeZone, now);
	const latest = metricsFor(settings).map(({ id, label, choices }) => {
		const row = newest.rows.find((item) => item.metric === id);
		const only: Entry | undefined = row?.entries.length === 1 ? row.entries[0] : undefined;
		const line = row && describeEntries(row.entries, settings)[0];
		return {
			id,
			label,
			text: line?.text ?? null,
			when: row ? describeDayBriefly(row.occurredAt, timeZone, now) : null,
			today: row !== undefined && isToday(row.occurredAt),
			urgent: line?.urgent ?? false,
			ordinary: only !== undefined && !only.urgent && choices.some((choice) => choice.id === only.choice && choice.ordinary)
		};
	});
	const times = newest.rows.filter((row) => row.metric !== 'weight' && isToday(row.occurredAt)).map((row) => row.occurredAt.getTime());

	const { rows } = await database.query(
		`SELECT u.id, u.occurred_at AS "occurredAt", u.note, u.version, u.moved_at AS "movedAt", ${entriesOf} AS entries, ${issuesOf} AS issues,
			(SELECT json_build_object('id', a.id, 'name', a.name) FROM foster_care.care_update n JOIN platform.animal a ON a.id = n.animal_id
			 WHERE n.id = u.moved_to) AS "movedTo",
			(SELECT name FROM platform.person WHERE id = u.moved_by) AS "movedBy",
			(SELECT json_build_object('id', a.id, 'name', a.name) FROM foster_care.care_update o JOIN platform.animal a ON a.id = o.animal_id
			 WHERE o.moved_to = u.id) AS "movedFrom"
		 FROM foster_care.care_update u WHERE u.animal_id = $1 AND u.removed_at IS NULL AND ${filterRule[filter]}
		 ORDER BY ${newestFirst} LIMIT $2`,
		[animalId, whole ? null : shortHistory + 1]
	);
	const days: CareRecord['days'] = [];
	for (const row of whole ? rows : rows.slice(0, shortHistory)) {
		const label = describeDay(row.occurredAt, timeZone, now);
		if (days.at(-1)?.label !== label) days.push({ label, items: [] });
		const summary = summarize(row.entries, settings);
		days.at(-1)?.items.push({
			id: row.id,
			time: describeTime(row.occurredAt, timeZone),
			lines: describeEntries(row.entries, settings),
			summary: summary.charAt(0).toUpperCase() + summary.slice(1),
			note: row.note,
			edited: row.version > 1,
			issues: row.issues,
			movedFrom: row.movedFrom,
			movedTo: row.movedTo && { ...row.movedTo, when: describeDayBriefly(row.movedAt, timeZone, now), by: row.movedBy }
		});
	}
	const counts = await database.query(
		`SELECT count(*) FILTER (WHERE u.removed_at IS NULL)::int AS shown, count(*) FILTER (WHERE u.removed_at IS NOT NULL)::int AS removed
		 FROM foster_care.care_update u WHERE u.animal_id = $1 AND ${filterRule.all}`,
		[animalId]
	);
	return {
		latest,
		todayAt: times.length ? describeTime(new Date(Math.max(...times)), timeZone) : null,
		days,
		filter,
		any: counts.rows[0].shown > 0,
		more: !whole && rows.length > shortHistory,
		removed: canChange ? counts.rows[0].removed : 0,
		canChange
	};
}

export async function getRemovedUpdates({ database, settings }: Store, person: Person | null, animalId: string, now = new Date()) {
	requirePermission(person, 'change updates', await findFostered(database, animalId));
	const { timeZone } = settings.organization;
	const { rows } = await database.query(
		`SELECT u.id, u.occurred_at AS "occurredAt", u.note, ${entriesOf} AS entries FROM foster_care.care_update u
		 WHERE u.animal_id = $1 AND u.removed_at IS NOT NULL ORDER BY u.removed_at DESC, u.id`,
		[animalId]
	);
	return {
		animal: await findAnimal(database, animalId, timeZone),
		updates: rows.map((row) => ({
			id: row.id as string,
			when: describeWhen(row.occurredAt, timeZone, now),
			lines: describeEntries(row.entries, settings),
			note: row.note as string | null
		}))
	};
}

// ---------------------------------------------------------------------------
// One update

export interface UpdatePage {
	id: string;
	animal: UpdateForm['animal'];
	when: string;
	recordedBy: string;
	lines: Line[];
	note: string | null;
	photos: PhotoTile[];
	issues: IssueName[];
	/** Oldest last. */
	earlier: { id: string; changedBy: string; changedWhen: string; when: string; lines: Line[]; note: string | null }[];
	removed: boolean;
	movedTo: { id: string; name: string } | null;
	movedFrom: { id: string; name: string } | null;
	canChange: boolean;
	/** Whom to call about urgent choices in this update. */
	contacts: Contact[];
	version: string;
}

/** A removed update is found only by people who could restore it. */
export async function getUpdatePage(
	{ database, settings }: Store,
	person: Person | null,
	animalId: string,
	updateId: string,
	now = new Date()
): Promise<UpdatePage> {
	requirePermission(person, 'view records');
	const canChange = can(person, 'change updates', await findFostered(database, animalId));
	const saved = await findUpdate(database, animalId, updateId);
	if (saved.removed && !canChange) throw new NotFoundError();
	const { timeZone } = settings.organization;
	const about = await database.query(
		`SELECT (SELECT name FROM platform.person WHERE id = u.recorded_by) AS "recordedBy", ${issuesOf} AS issues,
			(SELECT json_build_object('id', a.id, 'name', a.name) FROM foster_care.care_update n JOIN platform.animal a ON a.id = n.animal_id
			 WHERE n.id = u.moved_to) AS "movedTo",
			(SELECT json_build_object('id', a.id, 'name', a.name) FROM foster_care.care_update o JOIN platform.animal a ON a.id = o.animal_id
			 WHERE o.moved_to = u.id) AS "movedFrom"
		 FROM foster_care.care_update u WHERE u.id = $1`,
		[updateId]
	);
	// Versions from before a move stay with the update.
	const versions = await database.query(
		`WITH RECURSIVE same (id) AS (
			SELECT $1::uuid UNION SELECT o.id FROM foster_care.care_update o JOIN same ON o.moved_to = same.id
		 )
		 SELECT e.id::text, e.occurred_at AS "changedAt", e.before, p.name AS "changedBy"
		 FROM platform.change_event e JOIN platform.person p ON p.id = e.actor_person_id
		 WHERE e.entity = 'update' AND e.action = 'corrected' AND e.entity_id IN (SELECT id::text FROM same) ORDER BY e.id DESC`,
		[updateId]
	);
	const contacts = metricsFor(settings).flatMap((metric) =>
		saved.entries
			.filter((entry) => entry.metric === metric.id && entry.urgent)
			.flatMap((entry) => metric.choices.find((choice) => choice.id === entry.choice)?.contact ?? [])
	);
	return {
		id: saved.id,
		animal: await findAnimal(database, animalId, timeZone),
		when: describeWhen(saved.occurredAt, timeZone, now),
		recordedBy: about.rows[0].recordedBy,
		lines: describeEntries(saved.entries, settings),
		note: saved.note,
		photos: await photosOfUpdate(database, updateId, timeZone),
		issues: about.rows[0].issues,
		earlier: versions.rows.map((row) => ({
			id: row.id,
			changedBy: row.changedBy,
			changedWhen: describeWhen(row.changedAt, timeZone, now),
			when: describeWhen(new Date(row.before.occurredAt), timeZone, now),
			lines: describeEntries(row.before.entries, settings),
			note: row.before.note
		})),
		removed: saved.removed,
		movedTo: about.rows[0].movedTo,
		movedFrom: about.rows[0].movedFrom,
		canChange: canChange && !saved.movedTo,
		contacts: [...new Set(contacts)],
		version: String(saved.version)
	};
}

export interface MoveChoice {
	id: string;
	name: string;
	photo: ShownPhoto | null;
	/** "Last weight 2 lb 3 oz, yesterday", or null */
	weight: string | null;
}

/** The animals this person can edit, so an update can be moved between them. */
export async function getMoveChoices({ database, settings }: Store, person: Person | null, animalId: string, now = new Date()) {
	requirePermission(person, 'change updates', await findFostered(database, animalId));
	const { timeZone, units } = settings.organization;
	const { rows } = await database.query(
		`SELECT a.id, a.name, ${latestFoster} AS "fosterId", w.value, w.occurred_at AS "occurredAt"
		 FROM platform.animal a JOIN foster_care.foster_profile p ON p.animal_id = a.id
		 LEFT JOIN LATERAL (
			SELECT m.value, u.occurred_at FROM foster_care.metric_entry m JOIN foster_care.care_update u ON u.id = m.update_id
			WHERE m.animal_id = a.id AND m.metric = 'weight' AND ${visibleUpdate} ORDER BY ${newestFirst} LIMIT 1
		 ) w ON true
		 ORDER BY lower(a.name), a.id`
	);
	const allowed = rows.filter((row) => can(person, 'change updates', row));
	const photos = await displayPhotos(database, allowed.map((row) => row.id), timeZone);
	const choices = allowed.map(
		(row): MoveChoice => ({
			id: row.id,
			name: row.name,
			photo: photos.get(row.id) ?? null,
			weight: row.value && `Last weight ${describeWeight(Number(row.value), units.weight)}, ${describeDayBriefly(row.occurredAt, timeZone, now)}`
		})
	);
	return { from: choices.find((choice) => choice.id === animalId) ?? null, to: choices.filter((choice) => choice.id !== animalId) };
}
