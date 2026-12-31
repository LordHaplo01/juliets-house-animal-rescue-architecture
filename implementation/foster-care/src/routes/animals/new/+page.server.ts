import { randomUUID } from 'node:crypto';
import { fail, redirect } from '@sveltejs/kit';
import { addAnimal, getNewAnimalForm, sexNames, speciesNames } from '#lib/server/foster-care/animals.ts';
import { addPhoto } from '#lib/server/foster-care/photos.ts';
import { requirePermission } from '#lib/server/foster-care/permissions.ts';
import { InputError } from '#lib/server/foster-care/problems.ts';
import { application } from '#lib/server/platform/application.ts';
import { FileRefusedError } from '#lib/server/platform/documents.ts';
import { describeError, log } from '#lib/server/platform/log.ts';
import { animalFields, chosenFile, text } from '#lib/server/web/forms.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const app = application();
	const start = await getNewAnimalForm(app, locals.person);
	return {
		// The keys stay the same if saving is tried again, so nothing is added twice.
		start: { ...start, fields: { ...start.fields, requestKey: randomUUID() } },
		photo: {
			maximumMegabytes: app.settings.photos.maximumMegabytes,
			timeZone: app.settings.organization.timeZone,
			requestKey: randomUUID()
		},
		species: Object.entries(speciesNames),
		sexes: Object.entries(sexNames)
	};
};

export const actions: Actions = {
	default: async ({ locals, request }) => {
		const app = application();
		// Before the form is received, because it can hold a large photo.
		requirePermission(locals.person, 'add animal');
		const form = await request.formData();
		const fields = animalFields(form);
		let id: string;
		try {
			id = await addAnimal(app, locals.person, fields);
		} catch (problem) {
			if (problem instanceof InputError) return fail(400, { problems: problem.problems, fields });
			throw problem;
		}

		// The animal is safe now. A problem with the photo is explained on its page.
		const file = chosenFile(form, 'photo');
		let outcome = '';
		if (file) {
			try {
				await addPhoto(app, locals.person, id, { file, caption: '', taken: text(form, 'taken'), framing: text(form, 'framing'), requestKey: text(form, 'photoKey') });
			} catch (problem) {
				outcome = problem instanceof FileRefusedError ? problem.reason : problem instanceof InputError && problem.problems.taken ? 'date' : 'not saved';
				if (outcome === 'not saved') log('error', 'photo_not_saved', describeError(problem));
			}
		}
		redirect(303, `/animals/${id}${outcome ? `?photo=${encodeURIComponent(outcome)}` : ''}`);
	}
};
