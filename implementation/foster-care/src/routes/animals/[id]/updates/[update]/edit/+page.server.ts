import { randomUUID } from 'node:crypto';
import { redirect } from '@sveltejs/kit';
import { correctUpdate, getCorrectionForm, requireCanChangeUpdates } from '#lib/server/foster-care/updates.ts';
import { application } from '#lib/server/platform/application.ts';
import { chosenFile, text, updateFields } from '#lib/server/web/forms.ts';
import { addPhotoFromForm, explainUpdateNotSaved } from '#lib/server/web/updates.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const app = application();
	return {
		id: params.update,
		start: await getCorrectionForm(app, locals.person, params.id, params.update),
		photoKey: randomUUID(),
		maximumMegabytes: app.settings.photos.maximumMegabytes
	};
};

export const actions: Actions = {
	default: async ({ locals, params, request }) => {
		const app = application();
		await requireCanChangeUpdates(app, locals.person, params.id);
		const form = await request.formData();
		const fields = updateFields(form);
		const withPhotos = Number(text(form, 'photoCount')) > 0 || chosenFile(form, 'photo') !== undefined;
		try {
			await correctUpdate(app, locals.person, params.id, params.update, fields, { withPhotos });
		} catch (problem) {
			return explainUpdateNotSaved(problem, app.settings, fields);
		}
		const outcome = await addPhotoFromForm(app, locals.person, params.id, params.update, form);
		redirect(303, `/animals/${params.id}/updates/${params.update}?saved${outcome && `&photo=${encodeURIComponent(outcome)}`}`);
	}
};
