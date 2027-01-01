import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { addAnimal, editAnimal, getAnimalPage, getEditForm, getNewAnimalForm } from '../../src/lib/server/foster-care/animals.ts';
import { getHome } from '../../src/lib/server/foster-care/home.ts';
import { NotAllowedError } from '../../src/lib/server/foster-care/permissions.ts';
import { ChangedElsewhereError, InputError, NotFoundError } from '../../src/lib/server/foster-care/problems.ts';
import { birthDateFromAge, dateIn } from '../../src/lib/server/platform/dates.ts';
import { history } from '../support/database.ts';
import { useFosterCare } from '../support/foster-care.ts';

const care = useFosterCare();
const { resources } = care;
const today = () => dateIn('America/New_York');

async function refused(work: Promise<unknown>): Promise<Record<string, string>> {
	const problem = await work.then(() => undefined, (error) => error);
	expect(problem).toBeInstanceOf(InputError);
	return problem.problems;
}

test('needs only a name, and shows nothing about what is blank', async () => {
	const foster = await care.person('foster');
	const id = await care.animal(foster, { name: '  Gray   kitten ' });
	expect(await getAnimalPage(resources, foster, id)).toEqual({
		id,
		name: 'Gray kitten',
		personalLine: null,
		details: [],
		litter: null,
		photo: null,
		photos: [],
		ageKnown: false,
		removed: 0,
		preparing: false,
		canChange: true,
		intake: null,
		fosterChange: null
	});
	const home = await getHome(resources, foster);
	expect(home.animals).toEqual([
		{ id, name: 'Gray kitten', status: 'Added today', photo: null, canAddPhoto: true, canAddUpdate: true, weight: null, issues: [], needsFoster: false }
	]);
	expect(await history(resources.database, id)).toMatchObject([
		{ actor_kind: 'person', actor_person_id: foster.id, entity: 'animal', action: 'added', after: { name: 'Gray kitten', species: null } },
		{ action: 'foster assigned', after: { personId: foster.id } }
	]);
});

test('shows everything that is filled in', async () => {
	const foster = await care.person('foster');
	const mate = await care.animal(foster, { name: 'Mate', litter: 'new', newLitter: 'Test litter' });
	const { litters } = await getNewAnimalForm(resources, foster);
	const id = await care.animal(foster, {
		name: 'Full',
		species: 'cat',
		sex: 'female',
		markings: 'Calico <b>',
		birth: 'estimated',
		ageAmount: '9',
		ageUnit: 'weeks',
		litter: litters.find((litter) => litter.name === 'Test litter')?.id,
		personalLine: 'Loud'
	});
	const page = await getAnimalPage(resources, foster, id);
	expect(page).toMatchObject({
		personalLine: 'Loud',
		ageKnown: true,
		details: [
			{ label: 'Kind', value: 'Cat' },
			{ label: 'Age', value: 'About 9 weeks (estimated)' },
			{ label: 'Sex', value: 'Female' },
			{ label: 'Color or markings', value: 'Calico <b>' },
			{ label: 'Litter', value: 'Test litter' }
		],
		litter: { name: 'Test litter', mates: [{ id: mate, name: 'Mate', photo: null }] }
	});
	const exact = await care.animal(foster, { birth: 'exact', birthDate: '2024-02-29', species: 'other' });
	expect((await getAnimalPage(resources, foster, exact, new Date('2026-12-31T12:00:00Z')))).toMatchObject({
		details: [{ label: 'Age', value: '2 years' }, { label: 'Birthday', value: 'February 29, 2024' }]
	});
	const rough = await care.animal(foster, { birth: 'estimated', ageAmount: '5', ageUnit: 'months' });
	expect((await getAnimalPage(resources, foster, rough)).details).toEqual([{ label: 'Age', value: 'About 5 months (estimated)' }]);
});

test('explains each field that needs fixing', async () => {
	const foster = await care.person('foster');
	const add = (fields: object) => refused(care.animal(foster, fields));
	expect(Object.keys(await add({ name: ' ' }))).toEqual(['name']);
	expect(Object.keys(await add({ name: 'x'.repeat(61), species: 'dragon', sex: 'x', markings: 'x'.repeat(101), personalLine: 'x'.repeat(141) })).sort()).toEqual([
		'markings', 'name', 'personalLine', 'sex', 'species'
	]);
	expect(await add({ birth: 'exact', birthDate: '2026-02-30' })).toHaveProperty('birthDate');
	expect(await add({ birth: 'exact', birthDate: '2099-01-01' })).toHaveProperty('birthDate');
	expect(await add({ birth: 'exact', birthDate: '1902-01-01' })).toHaveProperty('birthDate');
	for (const ageAmount of ['', '-1', '2.5', 'two', '999']) {
		expect(await add({ birth: 'estimated', ageAmount, ageUnit: 'years' }), ageAmount).toHaveProperty('ageAmount');
	}
	expect(await add({ litter: 'new', newLitter: '' })).toHaveProperty('newLitter');
	expect(await add({ litter: 'made up' })).toHaveProperty('litter');
	expect(await add({ litter: randomUUID() })).toHaveProperty('litter');
	await care.animal(foster, { litter: 'new', newLitter: 'Once' });
	expect(await add({ litter: 'new', newLitter: 'ONCE' })).toHaveProperty('newLitter');
	expect((await getHome(resources, foster)).animals).toHaveLength(1);
});

test('the same form saved twice adds one animal', async () => {
	const foster = await care.person('foster');
	const fields = { name: 'Once', requestKey: randomUUID(), litter: 'new', newLitter: 'Saved once' };
	const ids = await Promise.all([1, 2, 3].map(() => addAnimal(resources, foster, fields)));
	expect(new Set(ids).size).toBe(1);
	expect((await getHome(resources, foster)).animals).toHaveLength(1);
	const other = await care.person('foster');
	await expect(addAnimal(resources, other, fields)).rejects.toBeInstanceOf(NotAllowedError);
});

test('records only what an edit changed, with the earlier value', async () => {
	const foster = await care.person('foster');
	const id = await care.animal(foster, { name: 'Before', species: 'cat', birth: 'estimated', ageAmount: '9', ageUnit: 'weeks' });
	const { fields } = await getEditForm(resources, foster, id);
	expect(fields).toMatchObject({ name: 'Before', birth: 'estimated', ageAmount: '9', ageUnit: 'weeks', version: '1' });
	await editAnimal(resources, foster, id, fields);
	expect(await history(resources.database, id)).toHaveLength(2);

	await editAnimal(resources, foster, id, { ...fields, name: 'After', litter: 'new', newLitter: 'Edit litter' });
	const events = await history(resources.database, id);
	expect(events).toHaveLength(3);
	expect(events[2]).toMatchObject({ action: 'changed', actor_person_id: foster.id, before: { name: 'Before', litterId: null } });
	expect(Object.keys(events[2].after).sort()).toEqual(['litterId', 'name']);
});

test('an estimate that is not changed keeps its birth date as time passes', async () => {
	const foster = await care.person('foster');
	const id = await care.animal(foster, { birth: 'estimated', ageAmount: '9', ageUnit: 'weeks' });
	const born = birthDateFromAge({ amount: 66, unit: 'days' }, today());
	await resources.database.query(`UPDATE platform.animal SET birth_date = $2 WHERE id = $1`, [id, born]);
	const read = async () => (await resources.database.query(`SELECT birth_date::text AS born FROM platform.animal WHERE id = $1`, [id])).rows[0].born;
	const { fields } = await getEditForm(resources, foster, id);
	expect(fields.ageAmount).toBe('9');
	await editAnimal(resources, foster, id, { ...fields, name: 'Renamed' });
	expect(await read()).toBe(born);
	await editAnimal(resources, foster, id, { ...fields, version: '2', ageAmount: '10' });
	expect(await read()).toBe(birthDateFromAge({ amount: 10, unit: 'weeks' }, today()));
});

test('refuses an edit based on an older copy, and saves none of it', async () => {
	const foster = await care.person('foster');
	const director = await care.person('health_director');
	const id = await care.animal(foster);
	const { fields } = await getEditForm(resources, foster, id);
	await editAnimal(resources, director, id, { ...fields, markings: 'Tabby' });
	await expect(editAnimal(resources, foster, id, { ...fields, name: 'Lost', litter: 'new', newLitter: 'Never made' })).rejects.toBeInstanceOf(ChangedElsewhereError);
	expect((await getAnimalPage(resources, foster, id)).name).toBe('Test Kitten');
	expect((await getNewAnimalForm(resources, foster)).litters.map((litter) => litter.name)).not.toContain('Never made');

	const same = (await getEditForm(resources, foster, id)).fields;
	const both = await Promise.allSettled([editAnimal(resources, foster, id, { ...same, name: 'One' }), editAnimal(resources, director, id, { ...same, name: 'Two' })]);
	expect(both.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
});

test('everyone who is signed in can view, and only the right people can change', async () => {
	const foster = await care.person('foster');
	const id = await care.animal(foster);
	const { fields } = await getEditForm(resources, foster, id);
	for (const [person, allowed] of [
		[await care.person('foster'), false],
		[await care.person(), false],
		[await care.person('health_director'), true],
		[await care.person('administrator'), true]
	] as const) {
		const page = await getAnimalPage(resources, person, id);
		expect(page).toMatchObject({ canChange: allowed, details: [{ label: 'Foster', value: foster.name }] });
		expect((await getHome(resources, person)).others.map((card) => card.id)).toContain(id);
		expect((await getHome(resources, person)).animals).toEqual([]);
		const { version } = (await getEditForm(resources, foster, id)).fields;
		const edit = editAnimal(resources, person, id, { ...fields, version });
		if (allowed) await edit;
		else await expect(edit).rejects.toBeInstanceOf(NotAllowedError);
	}
	await expect(getAnimalPage(resources, null, id)).rejects.toBeInstanceOf(NotAllowedError);
	await expect(getHome(resources, null)).rejects.toBeInstanceOf(NotAllowedError);
	await expect(care.animal(await care.person())).rejects.toBeInstanceOf(NotAllowedError);
	await expect(care.animal(await care.person('health_director'))).rejects.toBeInstanceOf(NotAllowedError);
	for (const missing of [randomUUID(), 'not-an-id', "'; --"]) {
		await expect(getAnimalPage(resources, foster, missing)).rejects.toBeInstanceOf(NotFoundError);
		await expect(editAnimal(resources, foster, missing, fields)).rejects.toBeInstanceOf(NotFoundError);
	}
});

test('an Administrator chooses the foster, and nobody else can', async () => {
	const administrator = await care.person('administrator');
	const foster = await care.person('foster');
	const other = await care.person('foster');
	expect((await getNewAnimalForm(resources, administrator)).fosters?.map((item) => item.id)).toContain(foster.id);
	expect((await getNewAnimalForm(resources, administrator)).fields.foster).toBe('none');
	expect((await getNewAnimalForm(resources, foster)).fosters).toBeNull();
	expect(await refused(care.animal(administrator, { foster: '' }))).toHaveProperty('foster');
	expect(await refused(care.animal(administrator, { foster: administrator.id }))).toHaveProperty('foster');
	const given = await care.animal(administrator, { foster: foster.id });
	expect((await getHome(resources, foster)).animals.map((card) => card.id)).toEqual([given]);
	const own = await care.animal(foster, { foster: other.id });
	const waiting = await care.animal(administrator, { foster: 'none' });
	expect((await getHome(resources, administrator)).needsFoster.map((card) => card.id)).toEqual([waiting]);
	expect((await getHome(resources, other)).others.find((card) => card.id === waiting)?.needsFoster).toBe(true);
	expect((await getHome(resources, foster)).animals.map((card) => card.id)).toContain(own);
	expect((await getHome(resources, other)).animals).toEqual([]);
});

test('the last foster can still edit after an assignment ends, until there is a new one', async () => {
	const first = await care.person('foster');
	const second = await care.person('foster');
	const id = await care.animal(first);
	// The application never leaves an animal like this, so the database is prepared directly.
	await care.asOwner(`UPDATE foster_care.foster_assignment SET ended_at = now() WHERE animal_id = $1`, [id]);
	expect((await getAnimalPage(resources, first, id)).canChange).toBe(true);
	await resources.database.query(`INSERT INTO foster_care.foster_assignment (animal_id, person_id) VALUES ($1, $2)`, [id, second.id]);
	expect((await getAnimalPage(resources, first, id)).canChange).toBe(false);
	expect((await getAnimalPage(resources, second, id)).canChange).toBe(true);
	await expect(
		resources.database.query(`INSERT INTO foster_care.foster_assignment (animal_id, person_id) VALUES ($1, $2)`, [id, first.id])
	).rejects.toMatchObject({ constraint: 'foster_assignment_one_current' });
});
