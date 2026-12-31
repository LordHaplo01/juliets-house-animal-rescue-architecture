import { redirect } from '@sveltejs/kit';
import { application } from '#lib/server/platform/application.ts';
import { describeError, log } from '#lib/server/platform/log.ts';
import { endSession, startSession } from '#lib/server/platform/sessions.ts';
import { claimFirstSignIn, findLinkedPerson, rememberUnlinkedAccount } from '#lib/server/platform/sign-in-links.ts';
import { decodeAttempt, SignInFailedError, SignInUnavailableError } from '#lib/server/platform/sign-in.ts';
import { attemptCookie, referenceCookie, sessionCookie } from '#lib/server/web/cookies.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url, cookies, getClientAddress }) => {
	const { database, settings, signIn, signInLimit } = application();
	if (!signInLimit.allows(getClientAddress())) redirect(303, '/sign-in?message=busy');

	const attempt = decodeAttempt(cookies.get(attemptCookie.name));
	// The values work once, whatever happens next.
	cookies.delete(attemptCookie.name, attemptCookie.options);
	if (!attempt) {
		log('warn', 'sign_in_failed', { reason: 'no matching attempt' });
		redirect(303, '/sign-in?message=failed');
	}

	const result = await signIn.finish(url.search, attempt).catch((problem) => {
		if (problem instanceof SignInUnavailableError) {
			log('error', 'sign_in_unavailable', describeError(problem.cause));
			return 'unavailable' as const;
		}
		if (!(problem instanceof SignInFailedError)) throw problem;
		log('warn', 'sign_in_failed', describeError(problem.cause));
		return 'failed' as const;
	});
	if (typeof result === 'string') redirect(303, `/sign-in?message=${result}`);

	const person = (await findLinkedPerson(database, result)) ?? (await claimFirstSignIn(database, result));
	if (!person) {
		const reference = await rememberUnlinkedAccount(database, result);
		log('warn', 'sign_in_refused', { reason: 'not linked', reference });
		cookies.set(referenceCookie.name, reference, referenceCookie.options);
		redirect(303, '/sign-in/not-linked');
	}
	if (!person.active) {
		log('warn', 'sign_in_refused', { reason: 'not active', personId: person.id });
		redirect(303, '/sign-in?message=not-active');
	}

	// A new session every time, so an earlier value can't be reused.
	const earlier = cookies.get(sessionCookie.name);
	if (earlier) await endSession(database, earlier);
	const token = await startSession(database, person.id, settings.sessions);
	cookies.set(sessionCookie.name, token, {
		...sessionCookie.options,
		maxAge: settings.sessions.maximumDays * 86_400
	});
	log('info', 'signed_in', { personId: person.id });
	redirect(303, attempt.returnTo);
};
