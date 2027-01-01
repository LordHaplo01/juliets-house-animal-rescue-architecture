import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { getHome } from '../../src/lib/server/foster-care/home.ts';
import {
	addIssue,
	editIssue,
	getIssueForm,
	getIssuePage,
	getIssues,
	getLinkChoices,
	type IssueFields,
	linkUpdates,
	removeOrRestoreIssue,
	setIssueStatus
} from '../../src/lib/server/foster-care/issues.ts';
import { NotAllowedError } from '../../src/lib/server/foster-care/permissions.ts';
import { addPhoto, changePhoto } from '../../src/lib/server/foster-care/photos.ts';
import { ChangedElsewhereError, InputError, NotFoundError } from '../../src/lib/server/foster-care/problems.ts';
import {
	addUpdate,
	correctUpdate,
	getCareRecord,
	getCorrectionForm,
	getNewUpdateForm,
	getUpdatePage,
	moveUpdate,
	removeOrRestoreUpdate,
	type UpdateFields
} from '../../src/lib/server/foster-care/updates.ts';
import type { Person } from '../../src/lib/server/platform/people.ts';
import { history } from '../support/database.ts';
import { useFosterCare } from '../support/foster-care.ts';
import { asFile, phonePhoto } from '../support/photos.ts';

const care = useFosterCare();
const { resources } = care;

const add = async (person: Person | null, animal: string, fields: IssueFields = {}) =>
	(await addIssue(resources, person, animal, { title: 'Nose injury', requestKey: randomUUID(), ...fields })).id;
const record = (person: Person, animal: string, fields: UpdateFields) => addUpdate(resources, person, animal, { requestKey: [randomUUID()], ...fields });
const open = (person: Person, animal: string, issue: string) => getIssuePage(resources, person, animal, issue);
const checkIns = async (person: Person, animal: string, issue: string) =>
	(await open(person, animal, issue)).timeline.flatMap((item) => (item.kind === 'check-in' ? [item.checkIn.id] : []));
const actions = async (issue: string) => (await history(resources.database, issue)).map((event) => event.action);

async function refused(work: Promise<unknown>): Promise<Record<string, string>> {
	const problem = await work.then(() => undefined, (error) => error);
	expect(problem).toBeInstanceOf(InputError);
	return problem.problems;
}

test('needs only a title, and blank is never shown as "no"', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const id = await add(foster, animal, { title: '  Nose   injury ' });
	const page = await open(foster, animal, id);
	expect(page).toMatchObject({ title: 'Nose injury', statusLabel: 'Open', description: null, photos: [], timeline: [], earlier: [], added: `Added today by ${foster.name}` });
	expect(page.details.map((detail) => detail.value)).toEqual([null, null, null, null]);
	expect(await getIssues(resources, foster, animal)).toMatchObject({
		open: [{ id, title: 'Nose injury', checked: 'Added today', contagious: false }],
		past: [],
		removed: []
	});
});

test('shows everything that is filled in', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const id = await add(foster, animal, {
		started: '2026-03-01',
		bodyArea: 'Nose',
		description: 'First\r\nsecond <b>',
		vet: 'yes',
		vetSeen: '2026-03-02',
		contagious: 'not_sure'
	});
	const page = await open(foster, animal, id);
	expect(page.details.map((detail) => detail.value)).toEqual(['March 1, 2026', 'Nose', 'Yes, March 2, 2026', 'Not sure']);
	expect(page.description).toBe('First\nsecond <b>');
	// The date belongs only to a visit.
	const no = await add(foster, animal, { vet: 'no', vetSeen: '2026-03-02', contagious: 'yes' });
	expect((await open(foster, animal, no)).details[2]?.value).toBe('No');
	expect((await getIssues(resources, foster, animal)).open.find((issue) => issue.id === no)?.contagious).toBe(true);
});

test('explains what can’t be saved', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	expect(await refused(add(foster, animal, { title: ' ' }))).toHaveProperty('title');
	expect(await refused(add(foster, animal, { title: 'x'.repeat(61) }))).toHaveProperty('title');
	expect(await refused(add(foster, animal, { started: '2099-01-01' }))).toHaveProperty('started');
	expect(await refused(add(foster, animal, { started: 'March' }))).toHaveProperty('started');
	expect(await refused(add(foster, animal, { vet: 'yes', vetSeen: '2099-01-01' }))).toHaveProperty('vetSeen');
	expect(await refused(add(foster, animal, { description: 'x'.repeat(2001) }))).toHaveProperty('description');
	expect((await getIssues(resources, foster, animal)).open).toEqual([]);
});

test('the same form saved twice adds one issue, with one first check-in for its photos', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const fields = { title: 'Sneezing', requestKey: randomUUID() };
	const saved = await Promise.all([1, 2, 3].map(() => addIssue(resources, foster, animal, fields, { withPhotos: true })));
	expect(new Set(saved.map((item) => item.id)).size).toBe(1);
	expect(new Set(saved.map((item) => item.updateId)).size).toBe(1);
	const { id, updateId } = saved[0]!;
	// Nothing is listed if the photos never arrive.
	expect(await checkIns(foster, animal, id)).toEqual([]);
	await addPhoto(resources, foster, animal, { file: asFile(await phonePhoto('jpeg')), caption: 'Day one', taken: '', requestKey: randomUUID(), updateId: updateId! });
	await resources.preparation.wake();
	expect(await open(foster, animal, id)).toMatchObject({ preparing: false, photos: [{ label: 'Today', photos: [{ caption: 'Day one' }] }] });
	expect(await checkIns(foster, animal, id)).toEqual([updateId]);
	await expect(addIssue(resources, foster, await care.animal(foster), fields)).rejects.toBeInstanceOf(NotFoundError);
});

test('an update can be about several issues, and a link is not a correction', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const nose = await add(foster, animal);
	const cough = await add(foster, animal, { title: 'Cough' });
	expect((await getNewUpdateForm(resources, foster, animal)).issues.map((issue) => issue.title)).toEqual(['Cough', 'Nose injury']);
	const id = await record(foster, animal, { note: ['Better'], issue: [nose, cough] });
	expect((await getUpdatePage(resources, foster, animal, id)).issues.map((issue) => issue.id)).toEqual([nose, cough]);
	expect((await getCareRecord(resources, foster, animal)).days[0]?.items[0]?.issues.map((issue) => issue.title)).toEqual(['Nose injury', 'Cough']);
	expect((await getIssues(resources, foster, animal)).open.map((issue) => issue.checked)).toEqual(['Checked today', 'Checked today']);

	const form = await getCorrectionForm(resources, foster, animal, id);
	expect(form.fields.issue?.toSorted()).toEqual([nose, cough].toSorted());
	await correctUpdate(resources, foster, animal, id, { ...form.fields, issue: [cough], issueChoices: ['offered'] });
	expect(await checkIns(foster, animal, nose)).toEqual([]);
	expect(await checkIns(foster, animal, cough)).toEqual([id]);
	expect(await getUpdatePage(resources, foster, animal, id)).toMatchObject({ version: '1', earlier: [] });
	expect(await actions(nose)).toEqual(['added', 'update linked', 'update unlinked']);
	// A form that didn't offer issues leaves the links alone.
	await correctUpdate(resources, foster, animal, id, { ...form.fields, issue: [], note: ['Much better'] });
	expect(await checkIns(foster, animal, cough)).toEqual([id]);
});

test('an update can’t be linked to another animal’s issue', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const other = await add(foster, await care.animal(foster));
	expect(await refused(record(foster, animal, { note: ['Wrong'], issue: [other] }))).toHaveProperty('issue');
	expect(await refused(record(foster, animal, { note: ['Wrong'], issue: ['made-up'] }))).toHaveProperty('issue');
	expect((await getCareRecord(resources, foster, animal)).any).toBe(false);
	const id = await record(foster, animal, { note: ['Here'] });
	await expect(
		resources.database.query(`INSERT INTO foster_care.issue_update (issue_id, update_id, animal_id) VALUES ($1, $2, $3)`, [other, id, animal])
	).rejects.toMatchObject({ code: '23503' });
});

test('saved updates and photos can be linked and unlinked', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const issue = await add(foster, animal);
	const older = await record(foster, animal, { note: ['Older'], when: ['other'], occurred: ['2026-03-01T09:00'] });
	const newer = await record(foster, animal, { note: ['Newer'] });
	await addPhoto(resources, foster, animal, { file: asFile(await phonePhoto('jpeg')), caption: '', taken: '2026-02-01T10:00', requestKey: randomUUID() });
	const choices = await getLinkChoices(resources, foster, animal, issue);
	expect(choices.map((choice) => [choice.note, choice.photos.length, choice.linked])).toEqual([
		['Newer', 0, false],
		['Older', 0, false],
		[null, 1, false]
	]);
	const all = choices.map((choice) => choice.id);
	await linkUpdates(resources, foster, animal, issue, all, [older, all[2]!]);
	await linkUpdates(resources, foster, animal, issue, all, [older, all[2]!]);
	expect(await checkIns(foster, animal, issue)).toEqual([older, all[2]]);
	expect((await open(foster, animal, issue)).photos).toHaveLength(1);
	// Only what was listed can change.
	await linkUpdates(resources, foster, animal, issue, [newer], [newer]);
	expect(await checkIns(foster, animal, issue)).toEqual([newer, older, all[2]]);
	await expect(linkUpdates(resources, foster, animal, issue, [], [newer])).rejects.toBeInstanceOf(ChangedElsewhereError);
	expect((await actions(issue)).filter((action) => action === 'update linked')).toHaveLength(3);
});

test('a resolved issue moves to the past and can be reopened', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const id = await add(foster, animal);
	const titles = async () => (await getHome(resources, foster)).animals.find((card) => card.id === animal)?.issues.map((issue) => issue.title);
	expect(await titles()).toEqual(['Nose injury']);
	await setIssueStatus(resources, foster, animal, id, 'watching');
	expect(await titles()).toEqual(['Nose injury']);
	await setIssueStatus(resources, foster, animal, id, 'resolved');
	await setIssueStatus(resources, foster, animal, id, 'resolved');
	expect(await titles()).toEqual([]);
	expect(await getIssues(resources, foster, animal)).toMatchObject({ open: [], past: [{ id, statusLabel: 'Resolved' }] });
	expect((await getNewUpdateForm(resources, foster, animal)).issues).toEqual([]);
	await setIssueStatus(resources, foster, animal, id, 'open');
	expect((await open(foster, animal, id)).timeline.map((item) => item.kind === 'status' && item.text)).toEqual([
		`Changed from Resolved to Open by ${foster.name}`,
		`Changed from Watching to Resolved by ${foster.name}`,
		`Changed from Open to Watching by ${foster.name}`
	]);
	expect(await refused(setIssueStatus(resources, foster, animal, id, 'cured'))).toHaveProperty('status');
});

test('an edit keeps the earlier version, and an older copy can’t overwrite it', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const id = await add(foster, animal, { vet: 'yes', vetSeen: '2026-03-02', description: 'Small' });
	const form = await getIssueForm(resources, foster, animal, id);
	await editIssue(resources, foster, animal, id, form);
	expect((await open(foster, animal, id)).earlier).toEqual([]);
	const changed = { ...form, title: 'Nose scratch', vet: '', description: '' };
	await editIssue(resources, foster, animal, id, changed);
	// Sent again after a lost connection
	await editIssue(resources, foster, animal, id, changed);
	const page = await open(foster, animal, id);
	expect(page).toMatchObject({ title: 'Nose scratch', description: null, earlier: [{ title: 'Nose injury', description: 'Small' }] });
	expect(page.details[2]?.value).toBeNull();
	expect(page.earlier[0]?.details[2]?.value).toBe('Yes, March 2, 2026');
	await expect(editIssue(resources, foster, animal, id, { ...form, title: 'Mine' })).rejects.toBeInstanceOf(ChangedElsewhereError);
});

test('removing an issue keeps its updates, and it can be restored', async () => {
	const foster = await care.person('foster');
	const visitor = await care.person();
	const animal = await care.animal(foster);
	const id = await add(foster, animal);
	const update = await record(foster, animal, { note: ['Kept'], issue: [id] });
	await removeOrRestoreIssue(resources, foster, animal, id, 'remove');
	expect(await getIssues(resources, foster, animal)).toMatchObject({ open: [], past: [], removed: [{ id }] });
	expect((await getIssues(resources, visitor, animal)).removed).toEqual([]);
	await expect(open(visitor, animal, id)).rejects.toBeInstanceOf(NotFoundError);
	expect(await getUpdatePage(resources, foster, animal, update)).toMatchObject({ note: 'Kept', issues: [] });
	// Correcting the update meanwhile doesn't lose the link.
	const form = await getCorrectionForm(resources, foster, animal, update);
	await correctUpdate(resources, foster, animal, update, { ...form.fields, issueChoices: ['offered'], note: ['Still kept'] });
	await expect(setIssueStatus(resources, foster, animal, id, 'resolved')).rejects.toBeInstanceOf(ChangedElsewhereError);
	await removeOrRestoreIssue(resources, foster, animal, id, 'restore');
	expect(await checkIns(foster, animal, id)).toEqual([update]);
	await removeOrRestoreUpdate(resources, foster, animal, update, 'remove');
	expect(await checkIns(foster, animal, id)).toEqual([]);
	await removeOrRestoreUpdate(resources, foster, animal, update, 'restore');
	expect(await checkIns(foster, animal, id)).toEqual([update]);
});

test('an update that moves to another animal leaves its issue', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const other = await care.animal(foster);
	const id = await add(foster, animal);
	const update = await record(foster, animal, { note: ['Wrong animal'], issue: [id] });
	const moved = await moveUpdate(resources, foster, animal, update, other, '1');
	expect(await checkIns(foster, animal, id)).toEqual([]);
	expect((await getUpdatePage(resources, foster, other, moved)).issues).toEqual([]);
	expect(await actions(id)).toEqual(['added', 'update linked', 'update unlinked']);
});

test('only the right people can change issues, and everyone signed in can see them', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const id = await add(foster, animal);
	for (const person of [await care.person('foster'), await care.person(), null]) {
		for (const work of [
			() => add(person, animal),
			() => editIssue(resources, person, animal, id, { title: 'No', version: '1' }),
			() => setIssueStatus(resources, person, animal, id, 'resolved'),
			() => removeOrRestoreIssue(resources, person, animal, id, 'remove'),
			() => linkUpdates(resources, person, animal, id, [], []),
			() => getIssueForm(resources, person, animal, id),
			() => getLinkChoices(resources, person, animal, id)
		]) {
			await expect(work()).rejects.toBeInstanceOf(NotAllowedError);
		}
	}
	expect(await open(await care.person(), animal, id)).toMatchObject({ title: 'Nose injury', canChange: false });
	await expect(getIssues(resources, null, animal)).rejects.toBeInstanceOf(NotAllowedError);
	await expect(getIssuePage(resources, null, animal, id)).rejects.toBeInstanceOf(NotAllowedError);
	for (const role of ['health_director', 'administrator'] as const) await setIssueStatus(resources, await care.person(role), animal, id, role === 'administrator' ? 'open' : 'watching');
	// Another foster can't reach it by way of their own animal.
	const other = await care.person('foster');
	await expect(setIssueStatus(resources, other, await care.animal(other), id, 'resolved')).rejects.toBeInstanceOf(NotFoundError);
	await expect(resources.database.query('DELETE FROM foster_care.health_issue')).rejects.toMatchObject({ code: '42501' });
});

test('a photo of a health issue is the display photo only when it is pinned or there is no other', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const photo = async (taken: string, updateId?: string) => {
		const { id } = await addPhoto(resources, foster, animal, { file: asFile(await phonePhoto('jpeg')), caption: '', taken, requestKey: randomUUID(), updateId });
		await resources.preparation.wake();
		return id;
	};
	const shown = async () => (await getHome(resources, foster)).animals.find((card) => card.id === animal)?.photo?.id;
	const issue = await add(foster, animal);
	const checkIn = await record(foster, animal, { note: ['Healing'], issue: [issue] });
	const injury = await photo('', checkIn);
	expect(await shown()).toBe(injury);
	const older = await photo('2026-01-01T10:00');
	expect(await shown()).toBe(older);

	// A resolved issue still counts, and a removed one doesn't.
	await setIssueStatus(resources, foster, animal, issue, 'resolved');
	expect(await shown()).toBe(older);
	await removeOrRestoreIssue(resources, foster, animal, issue, 'remove');
	expect(await shown()).toBe(injury);
	await removeOrRestoreIssue(resources, foster, animal, issue, 'restore');
	expect(await shown()).toBe(older);

	await changePhoto(resources, foster, animal, injury, 'pin');
	expect(await shown()).toBe(injury);
	await changePhoto(resources, foster, animal, injury, 'unpin');

	// Linking later has the same effect, and nothing else changes.
	const plain = await record(foster, animal, { note: ['Playing'] });
	const newest = await photo('', plain);
	expect(await shown()).toBe(newest);
	await linkUpdates(resources, foster, animal, issue, [plain], [plain]);
	expect(await shown()).toBe(older);
});
