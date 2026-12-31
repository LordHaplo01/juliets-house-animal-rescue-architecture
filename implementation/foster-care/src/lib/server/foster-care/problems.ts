/** Something in a form needs fixing. The text is shown beside the field and is safe to show. */
export class InputError extends Error {
	override name = 'InputError';
	readonly problems: Record<string, string>;

	constructor(problems: Record<string, string>) {
		super('Something in the form needs fixing.');
		this.problems = problems;
	}
}

/** The record doesn't exist, or this person can't know that it does. */
export class NotFoundError extends Error {
	override name = 'NotFoundError';
}

/** Someone else saved first. Nothing was saved. */
export class ChangedElsewhereError extends Error {
	override name = 'ChangedElsewhereError';
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const isId = (value: string) => uuid.test(value);

export function requireId(value: string): string {
	if (!isId(value)) throw new NotFoundError();
	return value;
}
