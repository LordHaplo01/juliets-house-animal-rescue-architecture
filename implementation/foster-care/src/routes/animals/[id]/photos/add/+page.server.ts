import { randomUUID } from 'node:crypto';
import { fail, redirect } from '@sveltejs/kit';
import { getAnimalPage } from '#lib/server/foster-care/animals.ts';
import { addPhoto, describeRefusal, requireCanAddPhotos } from '#lib/server/foster-care/photos.ts';
import { InputError } from '#lib/server/foster-care/problems.ts';
import { application } from '#lib/server/platform/application.ts';
import { FileRefusedError } from '#lib/server/platform/documents.ts';
import { chosenFile, text } from '#lib/server/web/forms.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const app = application();
	await requireCanAddPhotos(app, locals.person, params.id);
	const { id, name } = await getAnimalPage(app, locals.person, params.id);
	return {
		animal: { id, name },
		maximumMegabytes: app.settings.photos.maximumMegabytes,
		timeZone: app.settings.organization.timeZone,
		requestKey: randomUUID()
	};
};

export const actions: Actions = {
	/** One photo. With scripts, the page sends several one after another, so one problem doesn't affect the rest. */
	default: async ({ locals, params, request }) => {
		const app = application();
		// Checked before the photo is received.
		await requireCanAddPhotos(app, locals.person, params.id);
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
				taken: text(form, 'taken'),
				framing: text(form, 'framing'),
				requestKey: text(form, 'requestKey')
			});
		} catch (problem) {
			if (problem instanceof InputError) return fail(400, { message: Object.values(problem.problems).join(' ') });
			if (problem instanceof FileRefusedError) {
				return fail(400, { message: describeRefusal(problem, app.settings.photos.maximumMegabytes) });
			}
			throw problem;
		}
		redirect(303, `/animals/${params.id}`);
	}
};
