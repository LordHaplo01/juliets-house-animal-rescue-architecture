import { redirect } from '@sveltejs/kit';
import { application } from '#lib/server/platform/application.ts';
import { log } from '#lib/server/platform/log.ts';
import { endSession } from '#lib/server/platform/sessions.ts';
import { sessionCookie } from '#lib/server/web/cookies.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ cookies, locals }) => {
	const token = cookies.get(sessionCookie.name);
	if (token) await endSession(application().database, token);
	cookies.delete(sessionCookie.name, sessionCookie.options);
	log('info', 'signed_out', { personId: locals.person?.id });
	redirect(303, '/sign-in?message=signed-out');
};
