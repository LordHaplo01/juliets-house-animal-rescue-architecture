import { redirect } from '@sveltejs/kit';
import { application } from '#lib/server/platform/application.ts';
import { findSession } from '#lib/server/platform/sessions.ts';
import { safeReturnPath } from '#lib/server/platform/sign-in.ts';
import { sessionCookie } from '#lib/server/web/cookies.ts';
import type { PageServerLoad } from './$types';

const messages: Record<string, string> = {
	'signed-out': "You're signed out of Foster Care.",
	failed: "Sign-in didn't finish. Please try again.",
	unavailable: "Sign-in isn't available right now. Please try again in a few minutes.",
	'not-active': "This account can't be used right now. Please contact an Administrator.",
	busy: 'Too many sign-in attempts. Wait a minute, then try again.'
};

export const load: PageServerLoad = async ({ url, cookies }) => {
	const returnTo = safeReturnPath(url.searchParams.get('returnTo'));
	const token = cookies.get(sessionCookie.name);
	const { database, settings } = application();
	// Sign-in must stay reachable when the database is not, so a failed lookup is ignored here.
	const person = token && (await findSession(database, token, settings.sessions).catch(() => null));
	if (person) redirect(303, returnTo);
	const message = url.searchParams.get('message') ?? '';
	return {
		returnTo,
		signedOut: message === 'signed-out',
		message: Object.hasOwn(messages, message) ? messages[message] : undefined
	};
};
