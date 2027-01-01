import { randomUUID } from 'node:crypto';
import { redirect } from '@sveltejs/kit';
import { addUpdate, getNewUpdateForm, requireCanChangeUpdates } from '#lib/server/foster-care/updates.ts';
import { application } from '#lib/server/platform/application.ts';
import { chosenFile, text, updateFields } from '#lib/server/web/forms.ts';
import { addPhotoFromForm, explainUpdateNotSaved } from '#lib/server/web/updates.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const app = application();
	const start = await getNewUpdateForm(app, locals.person, params.id);
	// "Add check-in" opens the form with its issue already chosen.
	const issue = start.issues.filter((item) => item.id === url.searchParams.get('issue')).map((item) => item.id);
	return {
		// The keys stay the same if saving is tried again, so nothing is added twice.
		start: { ...start, fields: { ...start.fields, issue, requestKey: [randomUUID()] } },
		photoKey: randomUUID(),
		wanted: url.searchParams.get('metric'),
		maximumMegabytes: app.settings.photos.maximumMegabytes
	};
};

export const actions: Actions = {
	default: async ({ locals, params, request }) => {
		const app = application();
		// Before the form is received, because it can hold a large photo.
		await requireCanChangeUpdates(app, locals.person, params.id);
		const form = await request.formData();
		const fields = updateFields(form);
		const withPhotos = Number(text(form, 'photoCount')) > 0 || chosenFile(form, 'photo') !== undefined;
		let id: string;
		try {
			id = await addUpdate(app, locals.person, params.id, fields, { withPhotos });
		} catch (problem) {
			return explainUpdateNotSaved(problem, app.settings, fields);
		}
		const outcome = await addPhotoFromForm(app, locals.person, params.id, id, form);
		redirect(303, `/animals/${params.id}/updates/${id}?saved${outcome && `&photo=${encodeURIComponent(outcome)}`}`);
	}
};
