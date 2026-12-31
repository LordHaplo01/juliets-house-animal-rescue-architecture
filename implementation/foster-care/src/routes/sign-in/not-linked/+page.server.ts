import { redirect } from '@sveltejs/kit';
import { referenceCookie } from '#lib/server/web/cookies.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ cookies }) => {
	const reference = cookies.get(referenceCookie.name);
	if (!reference) redirect(303, '/sign-in');
	return { reference };
};
