import { fail, redirect } from '@sveltejs/kit';
import { getIssuePage, getLinkChoices, linkUpdates } from '#lib/server/foster-care/issues.ts';
import { ChangedElsewhereError } from '#lib/server/foster-care/problems.ts';
import { application } from '#lib/server/platform/application.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const app = application();
	const choices = await getLinkChoices(app, locals.person, params.id, params.issue);
	const { id, title, animal } = await getIssuePage(app, locals.person, params.id, params.issue);
	return { choices, issue: { id, title, animal } };
};

export const actions: Actions = {
	default: async ({ locals, params, request }) => {
		const form = await request.formData();
		const ids = (name: string) => form.getAll(name).filter((value) => typeof value === 'string');
		try {
			await linkUpdates(application(), locals.person, params.id, params.issue, ids('listed'), ids('update'));
		} catch (problem) {
			if (problem instanceof ChangedElsewhereError) return fail(409, { message: 'Not saved. Someone else changed this. Reload the page.' });
			throw problem;
		}
		redirect(303, `/animals/${params.id}/issues/${params.issue}`);
	}
};
