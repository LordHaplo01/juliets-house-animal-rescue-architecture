import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { blankAnimal, type TypedAnimal, type TypedIntake } from '../../src/lib/intake.ts';
import { getAnimalPage } from '../../src/lib/server/foster-care/animals.ts';
import { getHome } from '../../src/lib/server/foster-care/home.ts';
import { addIntake, changeAnimals, getIntakePage, getNewIntakeForm, listIntakes } from '../../src/lib/server/foster-care/intakes.ts';
import { NotAllowedError } from '../../src/lib/server/foster-care/permissions.ts';
import { InputError, NotFoundError } from '../../src/lib/server/foster-care/problems.ts';
import { getCareRecord } from '../../src/lib/server/foster-care/updates.ts';
import { birthDateFromAge, dateIn } from '../../src/lib/server/platform/dates.ts';
import type { Person } from '../../src/lib/server/platform/people.ts';
import { history } from '../support/database.ts';
import { useFosterCare } from '../support/foster-care.ts';

const care = useFosterCare();
const { resources } = care;

const typed = (animals: Partial<TypedAnimal>[] = [{}], more: Partial<TypedIntake> = {}): TypedIntake => ({
	where: '', when: '', foundOn: '', notes: '', description: '', message: '', foster: 'none', requestKey: randomUUID(), next: animals.length + 1,
	animals: animals.map((animal, index) => ({ ...blankAnimal(index + 1), ...animal })),
	...more
});
const add = (person: Person, ...form: Parameters<typeof typed>) => addIntake(resources, person, typed(...form));
const refused = async (work: Promise<unknown>): Promise<Record<string, string>> => {
	const problem = await work.then(() => undefined, (error) => error);
	expect(problem).toBeInstanceOf(InputError);
	return problem.problems;
};
const count = async () => (await resources.database.query(`SELECT (SELECT count(*) FROM foster_care.intake_report)::int AS reports, (SELECT count(*) FROM platform.animal)::int AS animals`)).rows[0];
const row = async (id: string) =>
	(await resources.database.query(`SELECT name, species, sex, markings, birth_date::text AS born, birth_date_estimated AS estimated FROM platform.animal WHERE id = $1`, [id])).rows[0];

test('one blank animal is enough, and is labeled and assigned to the foster who added it', async () => {
	const foster = await care.person('foster');
	const { id, animals } = await add(foster);
	expect(animals).toHaveLength(1);
	expect(await getAnimalPage(resources, foster, animals[0]!)).toMatchObject({ name: 'Animal', canChange: true, intake: { id }, fosterChange: null });
	expect((await getHome(resources, foster)).animals.map((animal) => animal.id)).toEqual(animals);
	expect(await getIntakePage(resources, foster, id)).toMatchObject({
		recordedBy: foster.name, details: [], notes: null, description: null, canAdd: true, animals: [{ name: 'Animal', foster: `With ${foster.name}` }]
	});
	// Nothing belongs in a note, so there is no update.
	expect((await getCareRecord(resources, foster, animals[0]!)).any).toBe(false);
});

test('several animals get their own details, and everything else goes in their first note', async () => {
	const foster = await care.person('foster');
	const { id, animals } = await add(
		foster,
		[
			{ species: 'cat', word: 'kitten', markings: 'orange', age: 'about 8 weeks', sex: 'female', condition: 'Thin\r\nCrusty eyes', behavior: 'Shy' },
			{ species: 'cat', word: 'kitten', markings: 'Orange', age: '6 to 8 weeks', breed: 'Maybe Manx', notes: 'Smallest' },
			{ name: ' Old  Tom ', species: 'cat' }
		],
		{ where: 'Behind the <b>barn</b>', when: 'this morning', foundOn: '2026-03-10', notes: 'No collars', description: 'Two kittens', message: ' And a cat ' }
	);
	expect(await row(animals[0]!)).toEqual({
		name: 'Orange kitten 1', species: 'cat', sex: 'female', markings: 'orange', born: birthDateFromAge({ amount: 8, unit: 'weeks' }, '2026-03-10'), estimated: true
	});
	expect(await row(animals[1]!)).toMatchObject({ name: 'Orange kitten 2', born: null, estimated: false });
	expect(await row(animals[2]!)).toMatchObject({ name: 'Old Tom' });
	const note = async (animal: string) => JSON.stringify((await getCareRecord(resources, foster, animal)).days);
	expect(await note(animals[0]!)).toContain(JSON.stringify('Condition: Thin\nCrusty eyes\nBehavior: Shy').slice(1, -1));
	expect(await note(animals[1]!)).toContain(JSON.stringify('Age: 6 to 8 weeks\nBreed: Maybe Manx\nNotes: Smallest').slice(1, -1));
	expect(await note(animals[2]!)).toBe('[]');

	const page = await getIntakePage(resources, foster, id);
	expect(page).toMatchObject({ notes: 'No collars', description: 'Two kittens\n\nAnd a cat' });
	expect(page.details).toEqual([
		{ label: 'Where', value: 'Behind the <b>barn</b>' }, { label: 'When', value: 'this morning' }, { label: 'Date found', value: 'March 10, 2026' }
	]);
	expect(page.animals.map((animal) => animal.id)).toEqual(animals);
	expect((await listIntakes(resources, foster))[0]).toMatchObject({ id, where: 'Behind the <b>barn</b>', animals: ['Orange kitten 1', 'Orange kitten 2', 'Old Tom'] });
	// The description is only in the report.
	const events = JSON.stringify((await resources.database.query(`SELECT * FROM platform.change_event WHERE actor_person_id = $1`, [foster.id])).rows);
	expect(events).not.toMatch(/Two kittens|No collars|barn/);
	expect((await history(resources.database, id)).map((event) => event.action)).toEqual(['added']);
});

test('without an exact date, an age counts back from today', async () => {
	const { animals } = await add(await care.person('foster'), [{ age: '2 years' }]);
	expect((await row(animals[0]!)).born).toBe(birthDateFromAge({ amount: 2, unit: 'years' }, dateIn('America/New_York')));
});

test('only an Administrator chooses the foster, and anything a foster sends is ignored', async () => {
	const foster = await care.person('foster');
	const other = await care.person('foster');
	const administrator = await care.person('administrator');
	const both = await care.person('foster', 'administrator');
	const fosterOf = async (person: Person, chosen: string) => {
		const { animals } = await add(person, [{}, {}], { foster: chosen });
		const { rows } = await resources.database.query(`SELECT person_id AS id FROM foster_care.foster_assignment WHERE animal_id = ANY($1)`, [animals]);
		return rows.map((item) => item.id);
	};
	for (const chosen of ['none', '', other.id, 'made up']) expect(await fosterOf(foster, chosen), chosen).toEqual([foster.id, foster.id]);
	for (const person of [administrator, both]) {
		expect(await fosterOf(person, 'none')).toEqual([]);
		expect(await fosterOf(person, other.id)).toEqual([other.id, other.id]);
		expect(await refused(add(person, [{}], { foster: administrator.id }))).toHaveProperty('foster');
		expect(await refused(add(person, [{}], { foster: '' }))).toHaveProperty('foster');
	}
	expect(await fosterOf(both, both.id)).toEqual([both.id, both.id]);

	expect((await getNewIntakeForm(resources, foster)).fosters).toBeNull();
	expect((await getNewIntakeForm(resources, administrator)).fosters?.map((item) => item.id)).not.toContain(administrator.id);
	const form = await getNewIntakeForm(resources, both);
	expect(form.fosters?.[0]).toEqual({ id: both.id, name: 'Me' });
	expect(form).toMatchObject({ recordedBy: both.name, fields: { foster: 'none', animals: [blankAnimal(1)] } });
});

test('only fosters and Administrators can add an intake, and everyone signed in can view one', async () => {
	const { id } = await add(await care.person('foster'));
	const before = await count();
	for (const person of [await care.person(), await care.person('health_director')]) {
		await expect(add(person)).rejects.toBeInstanceOf(NotAllowedError);
		await expect(getNewIntakeForm(resources, person)).rejects.toBeInstanceOf(NotAllowedError);
		expect(() => changeAnimals(person, typed(), 'add')).toThrow(NotAllowedError);
		expect(await getIntakePage(resources, person, id)).toMatchObject({ id, canAdd: false });
		expect((await listIntakes(resources, person)).map((intake) => intake.id)).toContain(id);
	}
	for (const work of [getIntakePage(resources, null, id), listIntakes(resources, null), addIntake(resources, null, typed())]) await expect(work).rejects.toBeInstanceOf(NotAllowedError);
	for (const missing of [randomUUID(), 'not-an-id']) await expect(getIntakePage(resources, await care.person(), missing)).rejects.toBeInstanceOf(NotFoundError);
	expect(await count()).toEqual(before);
});

test('the same form saved several times adds one report', async () => {
	const foster = await care.person('foster');
	const before = await count();
	const form = typed([{}, { species: 'dog' }]);
	const saved = await Promise.all([1, 2, 3].map(() => addIntake(resources, foster, form)));
	for (const result of saved) expect(result).toEqual(saved[0]);
	expect(await addIntake(resources, foster, form)).toEqual(saved[0]);
	expect(await count()).toEqual({ reports: before.reports + 1, animals: before.animals + 2 });
	await expect(addIntake(resources, await care.person('foster'), form)).rejects.toBeInstanceOf(NotFoundError);
});

test('explains each field that needs fixing, and saves nothing', async () => {
	const foster = await care.person('foster');
	const before = await count();
	expect(
		Object.keys(await refused(add(foster, [{}, { species: 'dragon', sex: 'x', name: 'x'.repeat(61), condition: 'x'.repeat(501) }], { foundOn: '2099-01-01', where: 'x'.repeat(201) }))).sort()
	).toEqual(['condition-2', 'foundOn', 'name-2', 'sex-2', 'species-2', 'where']);
	expect(await refused(add(foster, [{}], { foundOn: '2026-02-30' }))).toHaveProperty('foundOn');
	expect(await refused(add(foster, [{}], { description: 'x'.repeat(2500), message: 'x'.repeat(2500) }))).toHaveProperty('message');
	expect(await refused(add(foster, []))).toHaveProperty('form');
	expect(await refused(add(foster, Array(21).fill({})))).toHaveProperty('form');
	expect(await count()).toEqual(before);
	// Everything at its limit fits in one note.
	const most = { age: 'x'.repeat(60), breed: 'x'.repeat(60), condition: 'x'.repeat(500), behavior: 'x'.repeat(500), notes: 'x'.repeat(700), markings: 'x'.repeat(100) };
	expect((await add(foster, Array(20).fill(most))).animals).toHaveLength(20);
});

test('without scripts, a button adds or removes an animal and keeps what was typed', async () => {
	const foster = await care.person('foster');
	const two = changeAnimals(foster, typed([{ markings: 'Gray' }], { where: 'Barn' }), 'add');
	expect(two).toMatchObject({ where: 'Barn', next: 3, animals: [{ number: 1, markings: 'Gray' }, { number: 2, markings: '' }] });
	const one = changeAnimals(foster, two, 'remove-1');
	expect(one.animals.map((animal) => animal.number)).toEqual([2]);
	expect(changeAnimals(foster, one, 'remove-2')).toEqual(one);
	expect(changeAnimals(foster, one, 'add').animals.map((animal) => animal.number)).toEqual([2, 3]);
	expect(changeAnimals(foster, typed(Array(20).fill({})), 'add').animals).toHaveLength(20);
});
