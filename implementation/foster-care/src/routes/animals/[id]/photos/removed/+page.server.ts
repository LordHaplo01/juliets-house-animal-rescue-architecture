import { getRemovedPhotos } from '#lib/server/foster-care/photos.ts';
import { application } from '#lib/server/platform/application.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => ({
	id: params.id,
	...(await getRemovedPhotos(application(), locals.person, params.id))
});
