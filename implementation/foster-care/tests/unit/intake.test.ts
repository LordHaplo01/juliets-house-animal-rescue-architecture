import { expect, test } from 'vitest';
import {
	addAnimal,
	applyDraft,
	blankAnimal,
	type Draft,
	knownAnimals,
	nameAnimals,
	type OpenForm,
	openForm,
	type Question,
	readAge,
	removeAnimal,
	writeReply
} from '../../src/lib/intake.ts';

const open = () =>
	openForm({ where: '', when: '', foundOn: '', notes: '', description: '', message: '', foster: 'none', requestKey: '', next: 2, animals: [blankAnimal(1)] });
type Drafted = Partial<Draft['animals'][number]>;
const draft = (animals: Drafted[], report: Partial<Draft['report']> = {}): Draft => ({
	report: { where: '', when: '', foundOn: '', notes: '', ...report },
	animals: animals.map((animal) => ({ word: '', species: '', age: '', sex: '', breed: '', markings: '', condition: '', behavior: '', notes: '', number: null, ...animal }))
});
const values = (form: OpenForm, name: 'species' | 'markings' | 'age') => form.animals.map((animal) => animal.fields[name].value);
/** What the page does when a person types */
const type = (form: OpenForm, index: number, name: 'species' | 'markings' | 'age' | 'condition', value: string) =>
	Object.assign(form.animals[index]!.fields[name], { value, from: 'person' });

test('reads one clear age and never guesses', () => {
	for (const [words, amount, unit] of [
		['about 8 weeks', 8, 'weeks'], ['8-week-old', 8, 'weeks'], ['Two years old', 2, 'years'], ['~ 10 days', 10, 'days'], ['1 month', 1, 'months']
	] as const) {
		expect(readAge(words), words).toEqual({ amount, unit });
	}
	for (const words of ['', 'young', '6 to 8 weeks', '6-8 weeks', '2.5 years', '0 weeks', '90 years', 'a few weeks', '8', '1 year 2 months']) {
		expect(readAge(words), words).toBeUndefined();
	}
});

test('labels animals without a name, and numbers only repeated labels', () => {
	const name = (...animals: object[]) => nameAnimals(animals.map((animal, index) => ({ ...blankAnimal(index + 1), ...animal })));
	expect(name({})).toEqual(['Animal']);
	expect(name({ species: 'cat', markings: 'orange' })).toEqual(['Orange cat']);
	expect(name({ species: 'cat', markings: 'orange', word: 'kitten' })).toEqual(['Orange kitten']);
	expect(name({ species: 'cat', markings: 'black with white paws', age: 'about 8 weeks' })).toEqual(['Black kitten']);
	expect(name({ species: 'dog', age: '5 months' }, { species: 'dog', age: '7 months' })).toEqual(['Puppy', 'Dog']);
	expect(name({ species: 'guinea_pig' })).toEqual(['Guinea pig']);
	expect(name({ species: 'cat' }, { name: ' Cat 1 ' }, { species: 'cat' }, { name: 'Same' }, { name: 'Same' })).toEqual(['Cat 2', 'Cat 1', 'Cat 3', 'Same', 'Same']);
	expect([...(name({ species: 'cat', markings: 'x'.repeat(100) })[0] ?? '')].length).toBeLessThanOrEqual(60);
});

test('a draft fills empty fields and its own, and never what a person typed, changed, or cleared', () => {
	const form = open();
	type(form, 0, 'markings', 'Gray');
	form.report.where.value = 'Barn';
	form.report.where.from = 'person';
	// The first animal is no longer untouched, so a new one is added for the draft.
	expect(applyDraft(form, draft([{ species: 'cat', word: 'kitten', markings: 'orange', age: '8 weeks' }], { where: 'Field', when: 'today' }))).toEqual({ animals: 1, report: true });
	expect(values(form, 'markings')).toEqual(['Gray', 'orange']);
	expect(form.report.where.value).toBe('Barn');
	expect(form.report.when).toEqual({ value: 'today', from: 'assistant' });
	expect(form.animals[1]!.word).toBe('kitten');

	type(form, 1, 'age', '');
	applyDraft(form, draft([{ number: 1, markings: 'Blue', species: 'dog' }, { number: 2, age: '9 weeks', markings: 'cream' }]));
	expect(values(form, 'markings')).toEqual(['Gray', 'cream']);
	expect(values(form, 'age')).toEqual(['', '']);
	expect(values(form, 'species')).toEqual(['dog', 'cat']);
	// Something that is no longer mentioned stays.
	applyDraft(form, draft([]));
	expect(values(form, 'markings')).toEqual(['Gray', 'cream']);
});

test('a draft uses the blank animal first, unless it has photos, and stops at 20', () => {
	const form = open();
	applyDraft(form, draft([{ species: 'cat' }, { species: 'dog' }]));
	expect(values(form, 'species')).toEqual(['cat', 'dog']);
	const photographed = open();
	applyDraft(photographed, draft([{ species: 'cat' }]), (number) => number === 1);
	expect(values(photographed, 'species')).toEqual(['', 'cat']);
	applyDraft(form, draft(Array(25).fill({ species: 'bird' })));
	expect(form.animals).toHaveLength(20);
	expect(addAnimal(form)).toBeUndefined();
});

test('a removed animal is not added again, its number is not used again, and the last one stays', () => {
	const form = open();
	applyDraft(form, draft([{ species: 'cat', markings: 'orange' }, { species: 'cat', markings: 'black' }]));
	removeAnimal(form, 2);
	expect(knownAnimals(form).map(({ number, removed }) => [number, removed])).toEqual([[1, false], [2, true]]);
	applyDraft(form, draft([{ number: 2, species: 'cat' }]));
	applyDraft(form, draft([{ number: 1, species: 'cat' }, { species: 'cat', markings: 'Black' }]));
	expect(values(form, 'markings')).toEqual(['orange']);
	expect(addAnimal(form)?.number).toBe(3);
	removeAnimal(form, 3);
	removeAnimal(form, 1);
	expect(form.animals.map((animal) => animal.number)).toEqual([1]);
});

test('the reply counts the animals and asks about each missing item once', () => {
	const form = open();
	const asked: Question[] = [];
	const reply = (filled = { animals: 1, report: false }) => {
		const { text, asks } = writeReply(form, filled, asked);
		if (asks) asked.push(asks);
		return text;
	};
	expect(reply()).toBe('I filled in one animal. What kind of animal is it?');
	expect(reply()).toBe('I filled in one animal. About how old is it?');
	type(form, 0, 'condition', 'Thin');
	expect(reply({ animals: 0, report: true })).toBe('I filled in the report.');
	addAnimal(form);
	expect(reply({ animals: 2, report: false })).toBe("I filled in 2 animals. Did you notice anything about animal 2's condition, such as an injury?");
	expect(reply({ animals: 0, report: false })).toBe("I didn't find anything new to fill in.");
});
