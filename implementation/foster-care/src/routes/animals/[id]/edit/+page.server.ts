import { fail, redirect } from '@sveltejs/kit';
import { editAnimal, getEditForm, sexNames, speciesNames } from '#lib/server/foster-care/animals.ts';
import { ChangedElsewhereError, InputError } from '#lib/server/foster-care/problems.ts';
import { application } from '#lib/server/platform/application.ts';
import { animalFields } from '#lib/server/web/forms.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => ({
	id: params.id,
	start: await getEditForm(application(), locals.person, params.id),
	species: Object.entries(speciesNames),
	sexes: Object.entries(sexNames)
});

export const actions: Actions = {
	default: async ({ locals, params, request }) => {
		const fields = animalFields(await request.formData());
		try {
			await editAnimal(application(), locals.person, params.id, fields);
		} catch (problem) {
			if (problem instanceof InputError) return fail(400, { problems: problem.problems, fields });
			if (problem instanceof ChangedElsewhereError) {
				return fail(409, {
					message: 'Not saved. Someone else changed this. Copy anything you need, then reload.',
					fields
				});
			}
			throw problem;
		}
		redirect(303, `/animals/${params.id}`);
	}
};
