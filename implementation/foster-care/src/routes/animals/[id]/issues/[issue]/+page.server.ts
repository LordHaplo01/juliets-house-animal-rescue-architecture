import { fail, redirect } from '@sveltejs/kit';
import { getIssuePage, removeOrRestoreIssue, setIssueStatus } from '#lib/server/foster-care/issues.ts';
import { ChangedElsewhereError, InputError } from '#lib/server/foster-care/problems.ts';
import { application } from '#lib/server/platform/application.ts';
import { text } from '#lib/server/web/forms.ts';
import { explainPhotoOutcome } from '#lib/server/web/updates.ts';
import type { Action, Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const app = application();
	return {
		issue: await getIssuePage(app, locals.person, params.id, params.issue),
		photoProblem: explainPhotoOutcome(url.searchParams.get('photo'), app.settings.photos.maximumMegabytes)
	};
};

/** Runs a change, then goes back to the issue, so reloading the page doesn't send it again. */
const change = (work: (event: Parameters<Action>[0]) => Promise<void>): Action => async (event) => {
	try {
		await work(event);
	} catch (problem) {
		if (problem instanceof InputError) return fail(400, { message: Object.values(problem.problems).join(' ') });
		if (problem instanceof ChangedElsewhereError) return fail(409, { message: 'Not changed. Someone else changed this. Reload the page.' });
		throw problem;
	}
	redirect(303, `/animals/${event.params.id}/issues/${event.params.issue}`);
};

export const actions: Actions = {
	status: change(async ({ locals, params, request }) =>
		setIssueStatus(application(), locals.person, params.id, params.issue, text(await request.formData(), 'status'))
	),
	remove: change(({ locals, params }) => removeOrRestoreIssue(application(), locals.person, params.id, params.issue, 'remove')),
	restore: change(({ locals, params }) => removeOrRestoreIssue(application(), locals.person, params.id, params.issue, 'restore'))
};
