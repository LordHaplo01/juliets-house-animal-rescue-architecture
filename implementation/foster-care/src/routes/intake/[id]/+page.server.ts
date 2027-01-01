import { getIntakePage } from '#lib/server/foster-care/intakes.ts';
import { application } from '#lib/server/platform/application.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const intake = await getIntakePage(application(), locals.person, params.id);
	// Photos that were not saved, as the animal and the photo's place in its list. Only known values are shown.
	const again = url.searchParams.getAll('photo').flatMap((value) => {
		const [id, place = ''] = value.split('.');
		const animal = intake.animals.find((item) => item.id === id);
		return animal && /^([1-9]|1\d|20)$/.test(place) ? [{ id: animal.id, name: animal.name, place }] : [];
	});
	return { intake, saved: url.searchParams.has('saved'), again };
};
