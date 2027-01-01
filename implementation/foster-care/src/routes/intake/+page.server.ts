import { fail, redirect } from '@sveltejs/kit';
import { addIntake, changeAnimals, getNewIntakeForm, type SavedIntake } from '#lib/server/foster-care/intakes.ts';
import { requirePermission } from '#lib/server/foster-care/permissions.ts';
import { InputError } from '#lib/server/foster-care/problems.ts';
import { application } from '#lib/server/platform/application.ts';
import { intakeFields, text } from '#lib/server/web/forms.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const app = application();
	return {
		start: await getNewIntakeForm(app, locals.person),
		// Nothing else about the assistant reaches the browser.
		assistant: app.intakeAssistant !== null,
		maximumMegabytes: app.settings.photos.maximumMegabytes
	};
};

export const actions: Actions = {
	save: async ({ locals, request }) => {
		requirePermission(locals.person, 'add intake');
		const form = await request.formData();
		const fields = intakeFields(form);
		let saved: SavedIntake;
		try {
			saved = await addIntake(application(), locals.person, fields);
		} catch (problem) {
			if (problem instanceof InputError) return fail(400, { problems: problem.problems, fields });
			throw problem;
		}
		// The page sends the photos next, so it needs to know which animal is which.
		if (Number(text(form, 'photoCount')) > 0) return { saved };
		redirect(303, `/intake/${saved.id}?saved`);
	},
	/** Adds or removes an animal on the form without scripts. Nothing is saved. */
	animals: async ({ locals, request }) => {
		requirePermission(locals.person, 'add intake');
		const form = await request.formData();
		return { fields: changeAnimals(locals.person, intakeFields(form), text(form, 'change')) };
	}
};
