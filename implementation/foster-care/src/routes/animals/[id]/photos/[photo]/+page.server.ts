import { fail, redirect } from '@sveltejs/kit';
import { adjustPhoto, changePhoto, getPhotoPage, type PhotoChange, retryPhoto } from '#lib/server/foster-care/photos.ts';
import { InputError } from '#lib/server/foster-care/problems.ts';
import { application } from '#lib/server/platform/application.ts';
import { text } from '#lib/server/web/forms.ts';
import type { Action, Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => ({
	photo: await getPhotoPage(application(), locals.person, params.id, params.photo)
});

const change = (wanted: PhotoChange): Action => async ({ locals, params }) => {
	try {
		await changePhoto(application(), locals.person, params.id, params.photo, wanted);
	} catch (problem) {
		if (problem instanceof InputError) return fail(400, { message: Object.values(problem.problems).join(' ') });
		throw problem;
	}
	// Back to the photo, so reloading the page doesn't send the change again.
	redirect(303, `/animals/${params.id}/photos/${params.photo}`);
};

export const actions: Actions = {
	pin: change('pin'),
	unpin: change('unpin'),
	remove: change('remove'),
	restore: change('restore'),
	/** Sent by the page itself, which stays open and shows the result. */
	adjust: async ({ locals, params, request }) => {
		try {
			await adjustPhoto(application(), locals.person, params.id, params.photo, text(await request.formData(), 'framing'));
		} catch (problem) {
			if (problem instanceof InputError) return fail(400, { message: Object.values(problem.problems).join(' ') });
			throw problem;
		}
	},
	retry: async ({ locals, params }) => {
		await retryPhoto(application(), locals.person, params.id, params.photo);
		redirect(303, `/animals/${params.id}/photos/${params.photo}`);
	}
};
