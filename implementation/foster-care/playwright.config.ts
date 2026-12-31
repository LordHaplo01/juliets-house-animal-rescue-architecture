import { availableParallelism } from 'node:os';
import { defineConfig } from '@playwright/test';

export default defineConfig({
	testDir: 'tests/browser',
	// Each worker has its own application and database.
	workers: Math.min(3, Math.max(1, Math.floor(availableParallelism() / 2))),
	timeout: 60_000,
	expect: { timeout: 15_000 },
	reporter: 'list',
	use: {
		// Edge is part of Windows, so no browser is downloaded.
		channel: process.platform === 'win32' ? 'msedge' : undefined,
		trace: 'off',
		// A step that can't be done fails soon, instead of using up the whole test's time.
		actionTimeout: 8_000,
		navigationTimeout: 15_000
	},
	projects: [
		{ name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
		{ name: 'desktop', use: { viewport: { width: 1280, height: 800 } } }
	]
});
