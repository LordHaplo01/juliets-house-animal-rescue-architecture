import { fail, redirect } from '@sveltejs/kit';
import { getFosterForm, setFoster } from '#lib/server/foster-care/assignments.ts';
import { ChangedElsewhereError, InputError } from '#lib/server/foster-care/problems.ts';
import { application } from '#lib/server/platform/application.ts';
import { text } from '#lib/server/web/forms.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => ({ start: await getFosterForm(application(), locals.person, params.id) });

export const actions: Actions = {
	default: async ({ locals, params, request }) => {
		const form = await request.formData();
		const fields = { foster: text(form, 'foster'), assignment: text(form, 'assignment') };
		try {
			await setFoster(application(), locals.person, params.id, fields);
		} catch (problem) {
			if (problem instanceof InputError) return fail(400, { problem: problem.problems.foster, fields });
			if (problem instanceof ChangedElsewhereError) {
				return fail(409, { message: 'Not saved. Someone else changed the foster first. Reload the page to see who it is now.', fields });
			}
			throw problem;
		}
		redirect(303, `/animals/${params.id}`);
	}
};
