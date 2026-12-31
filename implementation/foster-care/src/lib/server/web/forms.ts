import { type AnimalFields, animalFieldNames } from '../foster-care/animals.ts';

/** A text field from a form. A file sent in its place counts as blank. */
export function text(form: FormData, name: string): string {
	const value = form.get(name);
	return typeof value === 'string' ? value : '';
}

export function animalFields(form: FormData): AnimalFields {
	return Object.fromEntries(animalFieldNames.map((name) => [name, text(form, name)]));
}

/** A chosen file. Browsers send an empty one when nothing was chosen. */
export function chosenFile(form: FormData, name: string): File | undefined {
	const value = form.get(name);
	return value instanceof File && (value.size > 0 || value.name !== '') ? value : undefined;
}
