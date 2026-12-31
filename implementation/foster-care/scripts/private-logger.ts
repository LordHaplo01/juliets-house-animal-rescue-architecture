import type { Logger } from 'vite';

/**
 * The development server prints the address of every request. After sign-in, that
 * address holds a one-time code, so everything after "?" is left out.
 */
export function withoutQueries(logger: Logger): Logger {
	const hide = (text: string) => text.replace(/\?[^\s\u001b]*/g, '');
	return {
		...logger,
		info: (text, options) => logger.info(hide(text), options),
		warn: (text, options) => logger.warn(hide(text), options),
		warnOnce: (text, options) => logger.warnOnce(hide(text), options),
		error: (text, options) => logger.error(hide(text), options)
	};
}
