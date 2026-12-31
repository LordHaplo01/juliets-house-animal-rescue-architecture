import { readdirSync, readFileSync } from 'node:fs';
import { connect } from 'node:net';
import { networkInterfaces } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { fillBlankTimeZone, fillOrganizationName, needsOrganizationName } from '../../scripts/private-files.ts';
import { parseSettings } from '../../src/lib/server/platform/settings.ts';
import { TestSignInProvider } from '../support/sign-in-provider.ts';

/** False if the connection is refused or gets no answer. */
function canConnect(host: string, port: number): Promise<boolean> {
	return new Promise((done) => {
		const socket = connect({ host, port, timeout: 1000 });
		const finish = (result: boolean) => () => (socket.destroy(), done(result));
		socket.on('connect', finish(true)).on('error', finish(false)).on('timeout', finish(false));
	});
}

const root = resolve(import.meta.dirname, '../..');

test('the test sign-in provider can be reached only from this computer', async () => {
	const provider = new TestSignInProvider('http://localhost:5173/sign-in/callback');
	await provider.start();
	try {
		const { address, port, family } = provider.address;
		expect(['127.0.0.1', '::1']).toContain(address);
		const discovery = '/application/foster-care/.well-known/openid-configuration';
		expect((await fetch(`http://localhost:${port}${discovery}`)).status).toBe(200);
		const loopback = family === 'IPv6' ? `[${address}]` : address;
		// The right computer, but not asked for as "localhost".
		expect((await fetch(`http://${loopback}:${port}${discovery}`)).status).toBe(403);
		const network = Object.values(networkInterfaces())
			.flat()
			.filter((item) => item && !item.internal && item.family === 'IPv4');
		const reached = await Promise.all(network.map((item) => canConnect(item?.address ?? '', port)));
		expect(reached).not.toContain(true);
	} finally {
		await provider.stop();
	}
});

test('the test sign-in provider refuses an application that is not on localhost', () => {
	for (const address of ['https://foster.example', 'http://localhost.example', 'http://192.0.2.1']) {
		expect(() => new TestSignInProvider(`${address}/sign-in/callback`)).toThrow('only for an application on localhost');
	}
});

test('no application source uses the test provider or local scripts', () => {
	const files = readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' }).filter((file) => /\.(ts|svelte)$/.test(file));
	expect(files.length).toBeGreaterThan(20);
	for (const file of files) {
		expect(readFileSync(join(root, 'src', file), 'utf8'), file).not.toMatch(/sign-in-provider|(from|import\()\s*['"][^'"]*(scripts|tests)\//);
	}
});

test('fills in blank settings and keeps everything that is filled in', () => {
	const fill = (text: string) => fillOrganizationName(fillBlankTimeZone(text, 'Etc/UTC'), 'Example');
	const blank = 'organization:\r\n  # name: ""\r\n  name: ""\r\n  timeZone:\r\nsessions:\r\n  idleDays: 14\r\n';
	const filled = 'organization:\r\n  # name: ""\r\n  name: "Example"\r\n  timeZone: "Etc/UTC"\r\nsessions:\r\n  idleDays: 14\r\n';
	expect(fill(blank)).toBe(filled);
	expect(fillOrganizationName(fillBlankTimeZone(filled, 'Europe/Paris'), 'Other')).toBe(filled);
	expect([blank, filled].map(needsOrganizationName)).toEqual([true, false]);
	// The made-up name from earlier versions is asked about. Any characters in the answer are safe.
	for (const earlier of ['"Example Animal Rescue"', 'Example Animal Rescue']) {
		const text = fillOrganizationName(`organization:\r\n  name: ${earlier}\r\n  timeZone: Etc/UTC\r\nsessions: { idleDays: 1, maximumDays: 2 }\r\n`, 'Paws "$&" \\ #1: Äpfel');
		expect(parseSettings(text).organization.name).toBe('Paws "$&" \\ #1: Äpfel');
	}
	expect(fill('organization:\n  name: Real Name\n  timeZone: ""\n')).toBe('organization:\n  name: Real Name\n  timeZone: "Etc/UTC"\n');
});
