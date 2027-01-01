import { randomUUID } from 'node:crypto';
import { redirect } from '@sveltejs/kit';
import { addIssue, getIssues, requireCanChangeIssues } from '#lib/server/foster-care/issues.ts';
import { application } from '#lib/server/platform/application.ts';
import { chosenFile, issueFields, text } from '#lib/server/web/forms.ts';
import { explainIssueNotSaved } from '#lib/server/web/issues.ts';
import { addPhotoFromForm } from '#lib/server/web/updates.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const app = application();
	await requireCanChangeIssues(app, locals.person, params.id);
	const { animal } = await getIssues(app, locals.person, params.id);
	return {
		animal,
		// The keys stay the same if saving is tried again, so nothing is added twice.
		start: { requestKey: randomUUID() },
		photo: { photoKey: randomUUID(), maximumMegabytes: app.settings.photos.maximumMegabytes }
	};
};

export const actions: Actions = {
	default: async ({ locals, params, request }) => {
		const app = application();
		// Before the form is received, because it can hold a large photo.
		await requireCanChangeIssues(app, locals.person, params.id);
		const form = await request.formData();
		const fields = issueFields(form);
		const withPhotos = Number(text(form, 'photoCount')) > 0 || chosenFile(form, 'photo') !== undefined;
		let saved: Awaited<ReturnType<typeof addIssue>>;
		try {
			saved = await addIssue(app, locals.person, params.id, fields, { withPhotos });
		} catch (problem) {
			return explainIssueNotSaved(problem, fields);
		}
		const outcome = saved.updateId && (await addPhotoFromForm(app, locals.person, params.id, saved.updateId, form));
		const query = new URLSearchParams({ ...(saved.updateId && { first: saved.updateId }), ...(outcome && { photo: outcome }) });
		redirect(303, `/animals/${params.id}/issues/${saved.id}${query.size ? `?${query}` : ''}`);
	}
};
