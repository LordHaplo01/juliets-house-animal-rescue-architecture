import { fail } from '@sveltejs/kit';
import type { IssueFields } from '../foster-care/issues.ts';
import { ChangedElsewhereError, InputError } from '../foster-care/problems.ts';

/** What the form shows when an issue was not saved. Anything unexpected is thrown again. */
export function explainIssueNotSaved(problem: unknown, fields: IssueFields) {
	if (problem instanceof InputError) return fail(400, { problems: problem.problems, fields });
	if (problem instanceof ChangedElsewhereError) {
		return fail(409, { message: 'Not saved. Someone else changed this. Copy anything you need, then reload.', fields });
	}
	throw problem;
}
