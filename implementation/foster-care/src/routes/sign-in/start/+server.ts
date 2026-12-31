import { redirect } from '@sveltejs/kit';
import { application } from '#lib/server/platform/application.ts';
import { describeError, log } from '#lib/server/platform/log.ts';
import { encodeAttempt, SignInUnavailableError } from '#lib/server/platform/sign-in.ts';
import { attemptCookie } from '#lib/server/web/cookies.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url, cookies, getClientAddress }) => {
	const { signIn, signInLimit } = application();
	if (!signInLimit.allows(getClientAddress())) redirect(303, '/sign-in?message=busy');

	const started = await signIn.start(url.searchParams.get('returnTo') ?? '/').catch((problem) => {
		if (!(problem instanceof SignInUnavailableError)) throw problem;
		log('error', 'sign_in_unavailable', describeError(problem.cause));
		return null;
	});
	if (!started) redirect(303, '/sign-in?message=unavailable');

	cookies.set(attemptCookie.name, encodeAttempt(started.attempt), attemptCookie.options);
	redirect(303, started.location, { external: [started.location.origin] });
};
