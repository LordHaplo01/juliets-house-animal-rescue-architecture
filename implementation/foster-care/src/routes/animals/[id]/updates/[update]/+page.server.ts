import { fail, redirect } from '@sveltejs/kit';
import { addPhoto, describeRefusal } from '#lib/server/foster-care/photos.ts';
import { ChangedElsewhereError, InputError } from '#lib/server/foster-care/problems.ts';
import { getUpdatePage, removeOrRestoreUpdate, requireCanChangeUpdates } from '#lib/server/foster-care/updates.ts';
import { application } from '#lib/server/platform/application.ts';
import { FileRefusedError } from '#lib/server/platform/documents.ts';
import { chosenFile, text } from '#lib/server/web/forms.ts';
import { explainPhotoOutcome } from '#lib/server/web/updates.ts';
import type { Action, Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const app = application();
	return {
		update: await getUpdatePage(app, locals.person, params.id, params.update),
		saved: url.searchParams.has('saved'),
		photoProblem: explainPhotoOutcome(url.searchParams.get('photo'), app.settings.photos.maximumMegabytes)
	};
};

const change = (wanted: 'remove' | 'restore'): Action => async ({ locals, params }) => {
	try {
		await removeOrRestoreUpdate(application(), locals.person, params.id, params.update, wanted);
	} catch (problem) {
		if (problem instanceof ChangedElsewhereError) return fail(409, { message: 'Not changed. Someone else changed this. Reload the page.' });
		throw problem;
	}
	// Back to the update, so reloading the page doesn't send the change again.
	redirect(303, `/animals/${params.id}/updates/${params.update}`);
};

export const actions: Actions = {
	remove: change('remove'),
	restore: change('restore'),
	/** One photo for this update, sent by the form after the update itself is saved. */
	photo: async ({ locals, params, request }) => {
		const app = application();
		// Checked before the photo is received.
		await requireCanChangeUpdates(app, locals.person, params.id);
		if (!app.uploadLimit.allows(locals.person?.id ?? '')) {
			return fail(429, { message: 'Too many photos at once. Wait a few minutes, then try again.' });
		}
		const form = await request.formData();
		const file = chosenFile(form, 'photo');
		if (!file) return fail(400, { message: 'Choose a photo first.' });
		try {
			await addPhoto(app, locals.person, params.id, {
				file,
				caption: text(form, 'caption'),
				taken: '',
				requestKey: text(form, 'requestKey'),
				updateId: params.update
			});
		} catch (problem) {
			if (problem instanceof InputError) return fail(400, { message: Object.values(problem.problems).join(' ') });
			if (problem instanceof FileRefusedError) return fail(400, { message: describeRefusal(problem, app.settings.photos.maximumMegabytes) });
			throw problem;
		}
	}
};
