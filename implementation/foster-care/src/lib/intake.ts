import type { Species } from './server/platform/animals.ts';

/**
 * What the intake form, the page, and the server share. Nothing here is sent anywhere.
 */
export const reportFields = ['where', 'when', 'foundOn', 'notes'] as const;
export type ReportField = (typeof reportFields)[number];
/** What the assistant can fill in for an animal. The name belongs to the person. */
export const draftFields = ['species', 'age', 'sex', 'breed', 'markings', 'condition', 'behavior', 'notes'] as const;
export type DraftField = (typeof draftFields)[number];
export const animalFields = ['name', ...draftFields] as const;
export type AnimalField = (typeof animalFields)[number];

export const mostAnimals = 20;
export const descriptionLimit = 4000;
export const reportLimits = { where: 200, when: 200, foundOn: 10, notes: 2000 } as const;
/** Together, what goes into an animal's first note stays within a note's own limit. */
export const animalLimits = { name: 60, species: 60, age: 60, sex: 10, breed: 60, markings: 100, condition: 500, behavior: 500, notes: 700 } as const;

/** The form's text, exactly as typed, so it can be shown again. */
export type TypedAnimal = Record<AnimalField, string> & {
	/** Stays with the animal and is never used again, even after it is removed. */
	number: number;
	/** "kitten" or "puppy", if the description used that word */
	word: string;
};
export type TypedIntake = Record<ReportField, string> & {
	/** Sent to the assistant */
	description: string;
	/** Typed but not sent */
	message: string;
	foster: string;
	requestKey: string;
	/** The number for the next animal */
	next: number;
	animals: TypedAnimal[];
};

export const blankAnimal = (number: number): TypedAnimal => ({
	number, word: '', name: '', species: '', age: '', sex: '', breed: '', markings: '', condition: '', behavior: '', notes: ''
});

/** Everything the person wrote for the report, sent or not */
export const wholeDescription = (...parts: string[]) => parts.map((part) => part.trim()).filter(Boolean).join('\n\n');

// ---------------------------------------------------------------------------
// Ages and names

const units = ['days', 'weeks', 'months', 'years'] as const;
const numberWords = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const clearAge = new RegExp(
	`^(?:(?:about|around|approximately|approx\\.?|roughly)\\s+|~\\s*)?(\\d{1,3}|${numberWords.join('|')})[\\s-]*(day|week|month|year)s?(?:[\\s-]+old)?\\.?$`,
	'i'
);

/** Reads one clear amount, such as "about 8 weeks". Anything else, such as "6 to 8 weeks", is not guessed at. */
export function readAge(words: string): { amount: number; unit: (typeof units)[number] } | undefined {
	const [, typed = '', unit = ''] = clearAge.exec(words.trim()) ?? [];
	const amount = /^\d/.test(typed) ? Number(typed) : numberWords.indexOf(typed.toLowerCase()) + 1;
	const found = units.find((item) => item === `${unit.toLowerCase()}s`);
	const perYear = { days: 365, weeks: 52, months: 12, years: 1 };
	return found && amount > 0 && amount / perYear[found] <= 60 ? { amount, unit: found } : undefined;
}

const kinds: Record<Species, string> = { cat: 'cat', dog: 'dog', rabbit: 'rabbit', guinea_pig: 'guinea pig', bird: 'bird', other: 'animal' };
const youngWords: Partial<Record<string, string>> = { cat: 'kitten', dog: 'puppy' };

type Labeled = Pick<TypedAnimal, 'name' | 'species' | 'word' | 'age' | 'markings'>;

function kindOf({ species, word, age }: Labeled): string {
	const young = youngWords[species];
	const amount = readAge(age);
	const months = amount && amount.amount * { days: 1 / 30.4, weeks: 7 / 30.4, months: 1, years: 12 }[amount.unit];
	if (young && (word === young || new RegExp(`\\b${young}\\b`, 'i').test(age) || (months !== undefined && months < 6))) return young;
	return kinds[species as Species] ?? 'animal';
}

function labelOf(animal: Labeled): string {
	const kind = kindOf(animal);
	// "Black with white paws, long tail" becomes "Black"
	const color = (animal.markings.trim().split(/[,;.(]|\s+with\s+/i)[0] ?? '').trim().replace(/\s+/g, ' ');
	const words = color.toLowerCase().endsWith(kind) ? color : `${color} ${kind}`.trim();
	// Leaves room for a number within the limit for a name
	const label = [...words].length <= 56 ? words : kind;
	return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Each animal's name. A blank one gets a label, and repeated labels are numbered. A typed name never changes. */
export function nameAnimals(animals: Labeled[]): string[] {
	const typed = animals.map((animal) => animal.name.trim().replace(/\s+/g, ' '));
	const labels = animals.map((animal, index) => (typed[index] ? '' : labelOf(animal)));
	const used = new Set(typed.filter(Boolean).map((name) => name.toLowerCase()));
	const counts = new Map<string, number>();
	return labels.map((label, index) => {
		if (!label) return typed[index] ?? '';
		if (!used.has(label.toLowerCase()) && labels.filter((other) => other === label).length === 1) return label;
		let count = counts.get(label) ?? 0;
		do count += 1;
		while (used.has(`${label} ${count}`.toLowerCase()));
		counts.set(label, count);
		return `${label} ${count}`;
	});
}

// ---------------------------------------------------------------------------
// The assistant's draft

/** A checked draft. Blank means that it was not stated. */
export interface Draft {
	report: Record<ReportField, string>;
	animals: (Record<DraftField, string> & { number: number | null; word: string })[];
}

/** What the assistant is told about each animal. A removed one is included, so that it isn't added again. */
export type KnownAnimal = Record<DraftField, string> & { number: number; word: string; removed: boolean };

export interface Field {
	value: string;
	/** Who filled it in. Once a person types, changes, or clears a field, it is theirs. */
	from: '' | 'person' | 'assistant';
}
export interface FormAnimal {
	number: number;
	word: string;
	fields: Record<AnimalField, Field>;
}
/** The form while it is open in the browser */
export interface OpenForm {
	report: Record<ReportField, Field>;
	animals: FormAnimal[];
	removed: FormAnimal[];
	next: number;
}

const field = (value: string): Field => ({ value, from: value ? 'person' : '' });
const fill = <K extends string>(names: readonly K[], value: (name: K) => string) =>
	Object.fromEntries(names.map((name) => [name, field(value(name))])) as Record<K, Field>;

const openAnimal = (animal: TypedAnimal): FormAnimal => ({
	number: animal.number,
	word: animal.word,
	fields: fill(animalFields, (name) => animal[name])
});

export const openForm = (typed: TypedIntake): OpenForm => ({
	report: fill(reportFields, (name) => typed[name]),
	animals: typed.animals.map(openAnimal),
	removed: [],
	next: typed.next
});

export function addAnimal(form: OpenForm): FormAnimal | undefined {
	if (form.animals.length >= mostAnimals) return undefined;
	form.animals.push(openAnimal(blankAnimal(form.next++)));
	return form.animals.at(-1);
}

export function removeAnimal(form: OpenForm, number: number): void {
	const found = form.animals.find((animal) => animal.number === number);
	if (!found || form.animals.length === 1) return;
	form.animals = form.animals.filter((animal) => animal !== found);
	form.removed.push(found);
}

export const typedAnimal = ({ number, word, fields }: FormAnimal): TypedAnimal => ({
	number,
	word,
	...(Object.fromEntries(animalFields.map((name) => [name, fields[name].value])) as Record<AnimalField, string>)
});

export function knownAnimals(form: OpenForm): KnownAnimal[] {
	const known = (removed: boolean) => (animal: FormAnimal) => {
		const { name: _, ...others } = typedAnimal(animal);
		return { ...others, removed };
	};
	return [...form.animals.map(known(false)), ...form.removed.map(known(true))];
}

/** Puts a drafted value in a field, unless the field is the person's. */
function put(target: Field, value: string): boolean {
	if (!value || target.from === 'person') return false;
	target.value = value;
	target.from = 'assistant';
	return true;
}

const untouched = (animal: FormAnimal) => animalFields.every((name) => animal.fields[name].value === '' && animal.fields[name].from === '');
const alike = (one: string, other: string) => one.trim().toLowerCase() === other.trim().toLowerCase();

/**
 * Fills in the form from a draft. It never replaces what a person typed, changed, or
 * cleared, never removes an animal, and never brings back one that a person removed.
 */
export function applyDraft(form: OpenForm, draft: Draft, hasPhotos: (number: number) => boolean = () => false): { animals: number; report: boolean } {
	let report = false;
	for (const name of reportFields) report = put(form.report[name], draft.report[name]) || report;

	// A removed animal that the draft lists as new is left out, once for each that was removed.
	const gone = form.removed.filter((animal) => !untouched(animal) && !draft.animals.some((item) => item.number === animal.number));
	let animals = 0;
	for (const item of draft.animals) {
		let target: FormAnimal | undefined;
		if (item.number !== null) {
			target = form.animals.find((animal) => animal.number === item.number);
		} else {
			const again = gone.findIndex(({ fields }) => alike(fields.species.value, item.species) && alike(fields.markings.value, item.markings));
			if (again >= 0) {
				gone.splice(again, 1);
				continue;
			}
			const numbered = (number: number) => draft.animals.some((other) => other.number === number);
			target = form.animals.find((animal) => untouched(animal) && !numbered(animal.number) && !hasPhotos(animal.number)) ?? addAnimal(form);
		}
		if (!target) continue;
		let filled = false;
		for (const name of draftFields) filled = put(target.fields[name], item[name]) || filled;
		if (item.species && target.fields.species.value === item.species) target.word = item.word;
		if (filled) animals += 1;
	}
	return { animals, report };
}

export type Question = 'species' | 'age' | 'condition';

/** The application writes the reply, not the model. It asks about one missing item, and about each item only once. */
export function writeReply(form: OpenForm, filled: { animals: number; report: boolean }, asked: readonly Question[]): { text: string; asks?: Question } {
	const count = filled.animals;
	const done = count
		? `I filled in ${count === 1 ? 'one animal' : `${count} animals`}.`
		: filled.report
			? 'I filled in the report.'
			: "I didn't find anything new to fill in.";
	for (const name of ['species', 'age', 'condition'] as const) {
		const missing = form.animals.flatMap((animal, index) => (animal.fields[name].value.trim() ? [] : [index + 1]));
		if (missing.length === 0 || asked.includes(name)) continue;
		const only = form.animals.length === 1;
		const [is, whose] = missing.length > 1 ? ['are they', 'their'] : only ? ['is it', 'its'] : [`is animal ${missing[0]}`, `animal ${missing[0]}'s`];
		const question = {
			species: `What kind of ${missing.length > 1 ? 'animals' : 'animal'} ${is}?`,
			age: `About how old ${is}?`,
			condition: `Did you notice anything about ${whose} condition, such as an injury?`
		}[name];
		return { text: `${done} ${question}`, asks: name };
	}
	return { text: done };
}
