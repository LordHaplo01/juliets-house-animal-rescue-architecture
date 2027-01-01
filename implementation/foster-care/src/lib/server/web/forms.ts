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
