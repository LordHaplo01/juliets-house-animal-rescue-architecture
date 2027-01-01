import { animalFields as intakeAnimalFields, reportFields, type TypedAnimal, type TypedIntake } from '../../intake.ts';
import { type AnimalFields, animalFieldNames } from '../foster-care/animals.ts';
import { type IssueFields, issueFieldNames } from '../foster-care/issues.ts';
import { type UpdateFields, updateFieldNames } from '../foster-care/updates.ts';

/** A text field from a form. A file sent in its place counts as blank. */
export function text(form: FormData, name: string): string {
	const value = form.get(name);
	return typeof value === 'string' ? value : '';
}

export function animalFields(form: FormData): AnimalFields {
	return Object.fromEntries(animalFieldNames.map((name) => [name, text(form, name)]));
}

export function issueFields(form: FormData): IssueFields {
	return Object.fromEntries(issueFieldNames.map((name) => [name, text(form, name)]));
}

/** An intake's animals are numbered, so "species-2" belongs to animal 2. */
export function intakeFields(form: FormData): TypedIntake {
	const numbers = form.getAll('animal').map(Number).filter((number) => Number.isInteger(number) && number > 0 && number < 1000);
	const unique = [...new Set(numbers)].slice(0, 100);
	const read = <K extends string>(names: readonly K[], suffix = '') =>
		Object.fromEntries(names.map((name) => [name, text(form, name + suffix)])) as Record<K, string>;
	return {
		...read([...reportFields, 'description', 'message', 'foster', 'requestKey']),
		next: Math.max(0, ...unique, Math.min(Number(text(form, 'next')) || 0, 1000) - 1) + 1,
		animals: unique.map((number): TypedAnimal => ({ number, ...read([...intakeAnimalFields, 'word'], `-${number}`) }))
	};
}

/** Every value of each known field, because several choices can be selected. */
export function updateFields(form: FormData): UpdateFields {
	return Object.fromEntries(
		updateFieldNames
			.map((name) => [name, form.getAll(name).filter((value) => typeof value === 'string')] as const)
			.filter(([, values]) => values.length > 0)
	);
}

/** A chosen file. Browsers send an empty one when nothing was chosen. */
export function chosenFile(form: FormData, name: string): File | undefined {
	const value = form.get(name);
	return value instanceof File && (value.size > 0 || value.name !== '') ? value : undefined;
}
