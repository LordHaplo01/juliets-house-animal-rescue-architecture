import { redirect } from '@sveltejs/kit';
import { editIssue, getIssueForm } from '#lib/server/foster-care/issues.ts';
import { application } from '#lib/server/platform/application.ts';
import { issueFields } from '#lib/server/web/forms.ts';
import { explainIssueNotSaved } from '#lib/server/web/issues.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => ({
	animal: `/animals/${params.id}`,
	address: `/animals/${params.id}/issues/${params.issue}`,
	start: await getIssueForm(application(), locals.person, params.id, params.issue)
});

export const actions: Actions = {
	default: async ({ locals, params, request }) => {
		const fields = issueFields(await request.formData());
		try {
			await editIssue(application(), locals.person, params.id, params.issue, fields);
		} catch (problem) {
			return explainIssueNotSaved(problem, fields);
		}
		redirect(303, `/animals/${params.id}/issues/${params.issue}`);
	}
};
