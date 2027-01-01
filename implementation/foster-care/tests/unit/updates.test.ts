import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { getAnimalPage } from '../../src/lib/server/foster-care/animals.ts';
import { getHome } from '../../src/lib/server/foster-care/home.ts';
import { NotAllowedError } from '../../src/lib/server/foster-care/permissions.ts';
import { addPhoto, changePhoto, getPhotoPage } from '../../src/lib/server/foster-care/photos.ts';
import { ChangedElsewhereError, InputError, NotFoundError } from '../../src/lib/server/foster-care/problems.ts';
import {
	addUpdate,
	correctUpdate,
	getCareRecord,
	getCorrectionForm,
	getMoveChoices,
	getNewUpdateForm,
	getRemovedUpdates,
	getUpdatePage,
	moveUpdate,
	QuestionError,
	removeOrRestoreUpdate,
	type UpdateFields
} from '../../src/lib/server/foster-care/updates.ts';
import type { Person } from '../../src/lib/server/platform/people.ts';
import { parseSettings } from '../../src/lib/server/platform/settings.ts';
import { history } from '../support/database.ts';
import { useFosterCare } from '../support/foster-care.ts';
import { asFile, phonePhoto } from '../support/photos.ts';

const care = useFosterCare();
const { resources } = care;

const pounds = (lb: string, oz: string): UpdateFields => ({ weightUnit: ['pounds'], pounds: [lb], ounces: [oz] });
const at = (occurred: string): UpdateFields => ({ when: ['other'], occurred: [occurred] });
const add = (person: Person | null, animal: string, fields: UpdateFields, more: { now?: Date; withPhotos?: boolean } = {}) =>
	addUpdate(resources, person, animal, { requestKey: [randomUUID()], ...fields }, more);
const correct = async (person: Person, animal: string, id: string, fields: UpdateFields) => {
	const form = await getCorrectionForm(resources, person, animal, id);
	await correctUpdate(resources, person, animal, id, { ...form.fields, ...fields });
};
const read = (person: Person, animal: string, more = {}) => getCareRecord(resources, person, animal, more);
const latest = async (person: Person, animal: string, metric: string) => (await read(person, animal)).latest.find((item) => item.id === metric)?.text;

async function failure<T extends Error>(work: Promise<unknown>, kind: new (...parts: never[]) => T): Promise<T> {
	const problem = await work.then(() => undefined, (error) => error);
	expect(problem).toBeInstanceOf(kind);
	return problem;
}
const refused = async (work: Promise<unknown>) => (await failure(work, InputError)).problems;

test('blank means not recorded, and nothing is chosen in advance', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const start = await getNewUpdateForm(resources, foster, animal);
	expect(start.fields).toMatchObject({ weightUnit: ['pounds'], temperatureUnit: ['fahrenheit'], when: ['now'] });
	expect(start.metrics.filter((metric) => start.fields[metric.id])).toEqual([]);

	const empty = await read(foster, animal);
	expect(empty.latest.every((item) => item.text === null && item.when === null)).toBe(true);
	expect(empty).toMatchObject({ any: false, days: [], removed: 0, canChange: true });
	expect(await refused(add(foster, animal, start.fields))).toHaveProperty('form');

	const id = await add(foster, animal, { ...start.fields, eating: ['ate_some'], pounds: [''], temperature: [' '] });
	const { rows } = await resources.database.query(`SELECT metric, choice, label_at_entry, urgent_at_entry FROM foster_care.metric_entry WHERE update_id = $1`, [id]);
	expect(rows).toEqual([{ metric: 'eating', choice: 'ate_some', label_at_entry: 'Ate some', urgent_at_entry: false }]);
	expect(await latest(foster, animal, 'eating')).toBe('Ate some');
	expect(await latest(foster, animal, 'stool')).toBeNull();
});

test('records everything together, and shows weights in pounds and ounces', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const id = await add(foster, animal, {
		...pounds('2', '3.5'),
		temperature: ['101.5'],
		temperatureUnit: ['fahrenheit'],
		stool: ['soft', 'bloody'],
		medication: ['  Half a   tablet '],
		note: ['First line\r\nSecond <b>line</b>']
	});
	const page = await getUpdatePage(resources, foster, animal, id);
	expect(page.lines.map((line) => [line.label, line.text])).toEqual([
		['Weight', '2 lb 3.5 oz'],
		['Stool', 'Soft, Bloody'],
		['Temperature', '101.5 °F'],
		['Medication', 'Half a tablet']
	]);
	expect(page).toMatchObject({ note: 'First line\nSecond <b>line</b>', recordedBy: foster.name, earlier: [], removed: false, contacts: [] });

	const other = await care.animal(foster);
	await add(foster, other, { weightUnit: ['grams'], grams: ['411'], temperature: ['38.6'], temperatureUnit: ['celsius'] });
	expect(await latest(foster, other, 'weight')).toBe('14.5 oz');
	expect(await latest(foster, other, 'temperature')).toBe('101.5 °F');
	const metric = parseSettings(
		'organization: { name: A, timeZone: Etc/UTC, units: { weight: grams, temperature: celsius } }\nsessions: { idleDays: 14, maximumDays: 90 }'
	);
	const shown = (await getCareRecord({ ...resources, settings: metric }, foster, other)).latest;
	expect(shown.find((item) => item.id === 'weight')?.text).toBe('411 g');
	expect(shown.find((item) => item.id === 'temperature')?.text).toBe('38.6 °C');
});

test.each([
	[{ pounds: [''], ounces: ['14.5'] }, '14.5 oz'],
	[{ pounds: ['1'], ounces: [''] }, '1 lb'],
	[{ pounds: ['2.5'], ounces: [''] }, '2 lb 8 oz'],
	[{ pounds: [''], ounces: ['35,5'] }, '2 lb 3.5 oz'],
	[{ weightUnit: ['grams'], grams: ['1,250'] }, '2 lb 12.1 oz']
] as [UpdateFields, string][])('reads the weight in %j', async (fields, expected) => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	await add(foster, animal, { weightUnit: ['pounds'], ...fields });
	expect(await latest(foster, animal, 'weight')).toBe(expected);
});

test('only what can’t be stored must be fixed', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const wrong = (fields: UpdateFields) => refused(add(foster, animal, fields));
	for (const fields of [pounds('two', ''), pounds('0', '0'), pounds('-1', ''), { weightUnit: ['grams'], grams: ['0'] }]) {
		expect(Object.keys(await wrong(fields)), JSON.stringify(fields)).toEqual(['weight']);
	}
	expect(await wrong({ temperature: ['warm'] })).toHaveProperty('temperature');
	expect(await wrong({ stool: ['made_up'] })).toHaveProperty('stool');
	expect(await wrong({ note: ['x'.repeat(2001)] })).toHaveProperty('note');
	expect(await wrong({ note: ['Later'], ...at('2099-01-01T10:00') })).toHaveProperty('occurred');
	expect(await wrong({ note: ['Someday'], ...at('') })).toHaveProperty('occurred');
	// Several choices are fine, except with the one that says nothing is wrong.
	expect(await wrong({ eyes_nose: ['clear', 'watery'] })).toHaveProperty('eyes_nose');
	expect(await wrong({ energy: ['quiet', 'playful'] })).toHaveProperty('energy');
	expect((await read(foster, animal)).any).toBe(false);
	await add(foster, animal, { eyes_nose: ['watery', 'sneezing'], energy: ['quiet'] });
	expect(await latest(foster, animal, 'eyes_nose')).toBe('Watery, Sneezing');
});

test('asks about a very different weight, and saves it anyway if told to', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	await add(foster, animal, { ...pounds('2', '3'), ...at('2026-03-01T09:00') });
	await add(foster, animal, { ...pounds('2', '9'), ...at('2026-03-02T09:00') });

	const fields = { ...pounds('29', ''), ...at('2026-03-03T09:00'), note: ['Kept'], requestKey: [randomUUID()] };
	const asked = await failure(add(foster, animal, fields), QuestionError);
	expect(asked.questions).toEqual([
		{ metric: 'weight', label: 'Weight', entered: '29 lb', last: expect.stringMatching(/^The last one was 2 lb 9 oz, Mar 2(, 2026)? \(\+423 oz\)\.$/) }
	]);
	expect(await latest(foster, animal, 'weight')).toBe('2 lb 9 oz');

	// The answer covers only the value that was asked about.
	const changed = { ...fields, ...pounds('28', ''), confirmed: [asked.confirmation] };
	await failure(add(foster, animal, changed), QuestionError);
	const id = await add(foster, animal, { ...fields, confirmed: [asked.confirmation] });
	expect(await latest(foster, animal, 'weight')).toBe('29 lb');
	// Editing something else later does not ask about the same weight again.
	await correct(foster, animal, id, { note: ['Really'] });

	// An earlier date is compared with the weight before it, not the newest one.
	await add(foster, animal, { ...pounds('2', '4'), ...at('2026-03-01T18:00') });
	expect((await failure(add(foster, animal, { ...pounds('9', ''), ...at('2026-03-01T20:00') }), QuestionError)).questions[0]?.last).toContain('2 lb 4 oz');
});

test('asks about a number outside the usual range', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const asked = await failure(add(foster, animal, { ...pounds('', '0.5'), temperature: ['1015'], temperatureUnit: ['fahrenheit'] }), QuestionError);
	expect(asked.questions.map((question) => [question.metric, question.last])).toEqual([
		['weight', 'There is no earlier one to compare with.'],
		['temperature', 'There is no earlier one to compare with.']
	]);
});

test('the same form saved twice adds one update', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const fields = { ...pounds('1', ''), requestKey: [randomUUID()] };
	const ids = await Promise.all([1, 2, 3].map(() => add(foster, animal, fields)));
	expect(new Set(ids).size).toBe(1);
	await expect(add(foster, await care.animal(foster), fields)).rejects.toBeInstanceOf(NotFoundError);
});

test('a correction can change everything, and the earlier version is kept', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const id = await add(foster, animal, { ...pounds('2', '3.5'), stool: ['soft'], note: ['Before'], ...at('2026-03-01T09:00') });
	const form = await getCorrectionForm(resources, foster, animal, id);
	expect(form.fields).toMatchObject({ pounds: ['2'], ounces: ['3.5'], stool: ['soft'], note: ['Before'], occurred: ['2026-03-01T09:00'], version: ['1'] });

	// Saving without a change records nothing.
	await correct(foster, animal, id, {});
	expect((await getUpdatePage(resources, foster, animal, id)).earlier).toEqual([]);

	const changes = { ounces: ['4'], stool: ['firm', 'loose'], energy: ['normal'], note: [''], occurred: ['2026-02-28T20:15'] };
	await correct(foster, animal, id, changes);
	const page = await getUpdatePage(resources, foster, animal, id);
	expect(page.lines.map((line) => line.text)).toEqual(['2 lb 4 oz', 'Firm, Loose', 'Normal']);
	expect(page).toMatchObject({ note: null, when: expect.stringContaining('8:15 PM') });
	expect(page.earlier).toMatchObject([{ note: 'Before', changedBy: foster.name, when: expect.stringContaining('9:00 AM') }]);
	expect(page.earlier[0]?.lines.map((line) => line.text)).toEqual(['2 lb 3.5 oz', 'Soft']);
	expect((await read(foster, animal)).days[0]?.items[0]).toMatchObject({ id, edited: true });

	// Someone who opened the form earlier can't overwrite this. Sending the same correction again is fine.
	await expect(correctUpdate(resources, foster, animal, id, { ...form.fields, note: ['Mine'] })).rejects.toBeInstanceOf(ChangedElsewhereError);
	await correctUpdate(resources, foster, animal, id, { ...form.fields, ...changes });
	expect((await getUpdatePage(resources, foster, animal, id)).earlier).toHaveLength(1);

	const cleared = { pounds: [''], ounces: [''], stool: [], energy: [] };
	expect(await refused(correct(foster, animal, id, cleared))).toHaveProperty('form');
	expect(await refused(correct(foster, animal, id, { occurred: ['2099-01-01T10:00'] }))).toHaveProperty('occurred');
	expect((await history(resources.database, id)).map((event) => event.action)).toEqual(['added', 'corrected']);
});

test('an update can’t be moved to a time after it was saved', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const id = await add(foster, animal, { note: ['Early'], ...at('2026-03-01T09:00') });
	await care.asOwner(`UPDATE foster_care.care_update SET recorded_at = '2026-03-01T15:00Z' WHERE id = $1`, [id]);
	expect((await refused(correct(foster, animal, id, { occurred: ['2026-03-01T12:00'] }))).occurred).toContain("can't have happened later");
	await correct(foster, animal, id, { occurred: ['2026-03-01T09:30'] });
});

test('a removed update stops counting and can be restored', async () => {
	const foster = await care.person('foster');
	const visitor = await care.person();
	const animal = await care.animal(foster);
	await add(foster, animal, { ...pounds('2', ''), ...at('2026-03-01T09:00') });
	const id = await add(foster, animal, { ...pounds('2', '2') });
	expect((await getHome(resources, foster)).animals[0]?.status).toBe('Weighed today');
	await removeOrRestoreUpdate(resources, foster, animal, id, 'remove');
	await removeOrRestoreUpdate(resources, foster, animal, id, 'remove');
	expect(await latest(foster, animal, 'weight')).toBe('2 lb');
	expect(await read(foster, animal)).toMatchObject({ removed: 1 });
	expect(await read(visitor, animal)).toMatchObject({ removed: 0, canChange: false });
	expect((await getRemovedUpdates(resources, foster, animal)).updates.map((update) => update.id)).toEqual([id]);
	await expect(getRemovedUpdates(resources, visitor, animal)).rejects.toBeInstanceOf(NotAllowedError);
	await expect(getUpdatePage(resources, visitor, animal, id)).rejects.toBeInstanceOf(NotFoundError);
	await removeOrRestoreUpdate(resources, foster, animal, id, 'restore');
	expect(await latest(foster, animal, 'weight')).toBe('2 lb 2 oz');
	expect((await history(resources.database, id)).map((event) => event.action)).toEqual(['added', 'removed', 'restored']);
});

test('an update moves to the right animal with its photos and history, and can be moved back', async () => {
	const foster = await care.person('foster');
	const director = await care.person('health_director');
	const wrong = await care.animal(foster, { name: 'Wrong' });
	const right = await care.animal(foster, { name: 'Right' });
	const id = await add(foster, wrong, { ...pounds('2', '3'), note: ['Hungry'], ...at('2026-03-01T09:00') });
	await correct(foster, wrong, id, { note: ['Very hungry'] });
	const photo = { file: asFile(await phonePhoto('jpeg')), caption: 'Dinner', taken: '', requestKey: randomUUID(), updateId: id };
	const { id: photoId } = await addPhoto(resources, foster, wrong, photo);
	expect((await addPhoto(resources, foster, wrong, photo)).id).toBe(photoId);
	await resources.preparation.wake();
	await changePhoto(resources, foster, wrong, photoId, 'pin');
	expect((await getMoveChoices(resources, director, wrong)).to.some((choice) => choice.id === right)).toBe(true);

	const version = '2';
	const moved = await moveUpdate(resources, director, wrong, id, right, version);
	expect(await moveUpdate(resources, director, wrong, id, right, version)).toBe(moved);
	const page = await getUpdatePage(resources, foster, right, moved);
	expect(page).toMatchObject({ note: 'Very hungry', recordedBy: foster.name, movedFrom: { id: wrong, name: 'Wrong' }, earlier: [{ note: 'Hungry' }] });
	expect(page.photos.map((item) => item.id)).toEqual([photoId]);
	expect(await getPhotoPage(resources, foster, right, photoId)).toMatchObject({ caption: 'Dinner', pinned: false });
	expect(await getAnimalPage(resources, foster, wrong)).toMatchObject({ photos: [], photo: null });

	// It counts only for the right animal, and both histories say so.
	expect(await latest(foster, right, 'weight')).toBe('2 lb 3 oz');
	expect(await latest(foster, wrong, 'weight')).toBeNull();
	expect((await read(foster, right)).days[0]?.items[0]).toMatchObject({ movedFrom: { name: 'Wrong' }, movedTo: null });
	expect((await read(foster, wrong)).days[0]?.items[0]).toMatchObject({ movedTo: { name: 'Right', by: director.name } });
	expect((await history(resources.database, id)).at(-1)).toMatchObject({ action: 'moved to another animal', actor_person_id: director.id });
	expect((await history(resources.database, moved)).at(-1)).toMatchObject({ action: 'moved from another animal' });
	await expect(removeOrRestoreUpdate(resources, foster, wrong, id, 'remove')).rejects.toBeInstanceOf(ChangedElsewhereError);

	const back = await moveUpdate(resources, foster, right, moved, wrong, version);
	expect(await getUpdatePage(resources, foster, wrong, back)).toMatchObject({ photos: [{ id: photoId }], earlier: [{ note: 'Hungry' }] });
	expect(await latest(foster, right, 'weight')).toBeNull();
});

test('only someone who can edit both animals can move an update', async () => {
	const foster = await care.person('foster');
	const other = await care.person('foster');
	const mine = await care.animal(foster);
	const theirs = await care.animal(other);
	const id = await add(foster, mine, { note: ['Mine'] });
	for (const person of [foster, other, await care.person(), null]) {
		await expect(moveUpdate(resources, person, mine, id, theirs, '1')).rejects.toBeInstanceOf(NotAllowedError);
	}
	expect((await getMoveChoices(resources, foster, mine)).to).toEqual([]);
	await expect(moveUpdate(resources, foster, mine, id, mine, '1')).rejects.toBeInstanceOf(InputError);
	await expect(moveUpdate(resources, await care.person('administrator'), mine, id, theirs, '9')).rejects.toBeInstanceOf(ChangedElsewhereError);
});

test('only the right people can add or change updates, and everyone signed in can see them', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const id = await add(foster, animal, { note: ['Private'] });
	for (const person of [await care.person('foster'), await care.person(), null]) {
		await expect(add(person, animal, { note: ['No'] })).rejects.toBeInstanceOf(NotAllowedError);
		await expect(correctUpdate(resources, person, animal, id, { note: ['No'], version: ['1'] })).rejects.toBeInstanceOf(NotAllowedError);
		await expect(removeOrRestoreUpdate(resources, person, animal, id, 'remove')).rejects.toBeInstanceOf(NotAllowedError);
		await expect(getCorrectionForm(resources, person, animal, id)).rejects.toBeInstanceOf(NotAllowedError);
	}
	expect(await getUpdatePage(resources, await care.person(), animal, id)).toMatchObject({ note: 'Private', canChange: false });
	await expect(getUpdatePage(resources, null, animal, id)).rejects.toBeInstanceOf(NotAllowedError);
	await expect(getCareRecord(resources, null, animal)).rejects.toBeInstanceOf(NotAllowedError);
	for (const role of ['health_director', 'administrator'] as const) await add(await care.person(role), animal, { note: [role] });
	// Another foster can't reach it by way of their own animal.
	const other = await care.person('foster');
	await expect(correctUpdate(resources, other, await care.animal(other), id, { note: ['No'], version: ['1'] })).rejects.toBeInstanceOf(NotFoundError);
	await expect(resources.database.query('DELETE FROM foster_care.care_update')).rejects.toMatchObject({ code: '42501' });
});

test('the history can be filtered, and is short until all of it is wanted', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const weight = await add(foster, animal, { ...pounds('2', ''), ...at('2026-03-01T09:00') });
	const health = await add(foster, animal, { stool: ['firm'], ...at('2026-03-02T09:00') });
	const medication = await add(foster, animal, { medication: ['Drops'], ...at('2026-03-03T09:00') });
	const note = await add(foster, animal, { note: ['Slept'], ...at('2026-03-03T10:00') });
	const shown = async (more: object) => (await read(foster, animal, more)).days.flatMap((day) => day.items).map((item) => item.id);
	expect(await shown({})).toEqual([note, medication, health, weight]);
	expect(await shown({ filter: 'weight' })).toEqual([weight]);
	expect(await shown({ filter: 'health' })).toEqual([health]);
	expect(await shown({ filter: 'medication' })).toEqual([medication]);
	expect(await shown({ filter: 'notes' })).toEqual([note]);
	for (let count = 0; count < 48; count++) await add(foster, animal, { note: [`Note ${count}`] });
	expect((await read(foster, animal)).more).toBe(true);
	expect(await shown({})).toHaveLength(50);
	expect(await shown({ whole: true })).toHaveLength(52);
});

test('settings can mark a choice urgent, and labels stay as they were', async () => {
	const settings = (label: string, urgent: boolean) =>
		parseSettings(
			`organization: { name: A, timeZone: Etc/UTC }\nsessions: { idleDays: 14, maximumDays: 90 }\ncontacts: { helper: { name: Test contact, phone: "000 000" } }\n` +
				`health: { metrics: { stool: { choices: { bloody: { label: ${label}${urgent ? ', urgent: helper' : ''} } } } } }`
		);
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const before = { ...resources, settings: settings('Old words', true) };
	const id = await addUpdate(before, foster, animal, { stool: ['bloody', 'loose'], requestKey: [randomUUID()] });
	expect(await getUpdatePage(before, foster, animal, id)).toMatchObject({ contacts: [{ name: 'Test contact' }], lines: [{ urgent: true }] });

	const after = { ...resources, settings: settings('New words', false) };
	expect(await getUpdatePage(after, foster, animal, id)).toMatchObject({ contacts: [], lines: [{ text: 'Loose, Old words', urgent: true }] });
	const form = await getCorrectionForm(after, foster, animal, id);
	await correctUpdate(after, foster, animal, id, { ...form.fields, note: ['Later'] });
	expect((await getUpdatePage(after, foster, animal, id)).lines[0]).toMatchObject({ text: 'Loose, Old words', urgent: true });
});

test('an update with only photos is allowed, and does not appear as an empty entry', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	await add(foster, animal, {}, { withPhotos: true });
	expect(await read(foster, animal)).toMatchObject({ any: false, days: [] });
	expect((await getHome(resources, foster)).animals[0]?.status).toBe('Added today');
});

test("today's results are apart from the last known ones, and only one ordinary choice is marked ordinary", async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const now = new Date('2026-07-01T16:00:00Z');
	// Late in the evening in New York is already the next day in UTC.
	await add(foster, animal, { ...at('2026-06-30T23:30'), stool: ['firm'], eating: ['ate_little'] }, { now });
	await add(foster, animal, { ...at('2026-07-01T08:10'), eating: ['ate_well'], eyes_nose: ['watery', 'sneezing'], medication: ['Eye drops'] }, { now });
	await add(foster, animal, { ...at('2026-07-01T09:30'), ...pounds('2', '3') }, { now });
	const record = await read(foster, animal, { now });
	const shown = (id: string) => record.latest.find((item) => item.id === id);
	expect(shown('eating')).toMatchObject({ text: 'Ate well', today: true, ordinary: true });
	expect(shown('eyes_nose')).toMatchObject({ text: 'Watery, Sneezing', today: true, ordinary: false });
	expect(shown('medication')).toMatchObject({ today: true, ordinary: false });
	expect(shown('weight')).toMatchObject({ today: true, ordinary: false });
	expect(shown('stool')).toMatchObject({ text: 'Firm', when: 'yesterday', today: false, ordinary: true });
	expect(shown('ears')).toMatchObject({ text: null, when: null, today: false, ordinary: false });
	expect(record.todayAt).toBe('8:10 AM');
	expect(record.days.flatMap((day) => day.items).map((item) => item.summary)).toEqual([
		'Weight 2 lb 3 oz', 'Ate well, eyes and nose watery and sneezing, medication: Eye drops', 'Ate very little, stool firm'
	]);
});

test('Home lists the 8 newest updates and photos of the person\'s own animals', async () => {
	const foster = await care.person('foster');
	const other = await care.person('foster');
	const now = new Date('2026-07-01T16:00:00Z');
	const animal = await care.animal(foster, { name: 'Mine' });
	await add(other, await care.animal(other, { name: 'Theirs' }), { note: ['Not listed'] }, { now });
	expect((await getHome(resources, foster, now)).recent).toEqual([]);
	await addPhoto(resources, foster, animal, { file: asFile(await phonePhoto('jpeg')), caption: '', taken: '2026-06-30T10:00', requestKey: randomUUID() }, now);
	await add(foster, animal, { ...at('2026-07-01T08:00'), note: ['Private words'] }, { now });
	const removed = await add(foster, animal, { ...at('2026-07-01T08:30'), stool: ['soft'] }, { now });
	await add(foster, animal, { ...at('2026-07-01T09:00'), eating: ['ate_well'], energy: ['playful'] }, { now });
	await removeOrRestoreUpdate(resources, foster, animal, removed, 'remove');
	expect((await getHome(resources, foster, now)).recent.map(({ name, text, when }) => [name, text, when])).toEqual([
		['Mine', 'ate well, playful', 'Today, 9:00 AM'],
		['Mine', 'was updated', 'Today, 8:00 AM'],
		['Mine', 'has a photo', 'Yesterday, 10:00 AM']
	]);
	for (let count = 0; count < 8; count++) await add(foster, animal, { energy: ['normal'] }, { now });
	expect((await getHome(resources, foster, now)).recent.map((item) => item.text)).toEqual(Array(8).fill('energy normal'));
});
