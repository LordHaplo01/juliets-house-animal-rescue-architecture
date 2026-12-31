import { fail, redirect } from '@sveltejs/kit';
import { ChangedElsewhereError, InputError, NotFoundError } from '#lib/server/foster-care/problems.ts';
import { getMoveChoices, getUpdatePage, moveUpdate } from '#lib/server/foster-care/updates.ts';
import { application } from '#lib/server/platform/application.ts';
import { text } from '#lib/server/web/forms.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const app = application();
	const { from, to } = await getMoveChoices(app, locals.person, params.id);
	const update = await getUpdatePage(app, locals.person, params.id, params.update);
	if (!from || update.removed || update.movedTo) throw new NotFoundError();
	return { update, from, choices: to, chosen: to.find((choice) => choice.id === url.searchParams.get('to')) ?? null };
};

export const actions: Actions = {
	default: async ({ locals, params, request }) => {
		const form = await request.formData();
		const to = text(form, 'to');
		let id: string;
		try {
			id = await moveUpdate(application(), locals.person, params.id, params.update, to, text(form, 'version'));
		} catch (problem) {
			if (problem instanceof InputError) return fail(400, { message: Object.values(problem.problems).join(' ') });
			if (problem instanceof ChangedElsewhereError) return fail(409, { message: 'Not moved. Someone else changed this. Reload the page.' });
			throw problem;
		}
		redirect(303, `/animals/${to}/updates/${id}`);
	}
};
