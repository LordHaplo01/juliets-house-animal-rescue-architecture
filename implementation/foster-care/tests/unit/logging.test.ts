import { afterEach, expect, test, vi } from 'vitest';
import { isDatabaseUnavailable } from '../../src/lib/server/platform/database.ts';
import { describeError, log, referenceCode } from '../../src/lib/server/platform/log.ts';
import { RateLimit } from '../../src/lib/server/platform/rate-limit.ts';
import { createLogger } from 'vite';
import { withoutQueries } from '../../scripts/private-logger.ts';

afterEach(() => vi.restoreAllMocks());

test('describes an error without its message, which may hold private values', () => {
	const output = vi.spyOn(console, 'error').mockImplementation(() => {});
	const error = Object.assign(new Error('Key (email)=(private@example.com)\nprivate line'), { code: '23505' });
	log('error', 'example', { reference: 'ABCD-EFGH', ...describeError(error) });
	const line = String(output.mock.calls[0]?.[0]);
	expect(line).not.toContain('private');
	expect(JSON.parse(line)).toMatchObject({ event: 'example', errorType: 'Error', errorCode: '23505' });
});

test('reference codes are easy to read and do not repeat', () => {
	const codes = new Set(Array.from({ length: 2000 }, referenceCode));
	expect(codes.size).toBe(2000);
	for (const code of codes) expect(code).toMatch(/^[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}$/);
});

test('tells an unreachable database from a refused request', () => {
	expect(isDatabaseUnavailable(Object.assign(new Error(), { code: 'ECONNREFUSED' }))).toBe(true);
	expect(isDatabaseUnavailable(Object.assign(new Error(), { code: '57P01' }))).toBe(true);
	expect(isDatabaseUnavailable(Object.assign(new Error(), { code: '42501' }))).toBe(false);
	expect(isDatabaseUnavailable('text')).toBe(false);
});

test('limits each address separately and starts again after the window', () => {
	const limit = new RateLimit(2, 1000);
	expect([limit.allows('a', 0), limit.allows('a', 1), limit.allows('a', 2)]).toEqual([true, true, false]);
	expect(limit.allows('b', 2)).toBe(true);
	expect(limit.allows('a', 1001)).toBe(true);
});

test('the development server does not print one-time sign-in codes', () => {
	const lines: string[] = [];
	const logger = createLogger();
	const collect = (text: string) => void lines.push(text);
	Object.assign(logger, { info: collect, error: collect });
	const quiet = withoutQueries(logger);
	quiet.info('303 GET /sign-in/callback?code=private&state=private');
	quiet.info('200 GET /sign-in/__data.json\u001b[2m?code=private\u001b[22m');
	quiet.error('500 GET /sign-in/callback?code=private');
	expect(lines.join()).toContain('303 GET /sign-in/callback');
	expect(lines.join()).not.toContain('private');
});
