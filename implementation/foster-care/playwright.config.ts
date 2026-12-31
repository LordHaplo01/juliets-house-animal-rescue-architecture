import { defineConfig } from '@playwright/test';

export default defineConfig({
	testDir: 'tests/browser',
	// Phone and desktop run side by side, each with its own application and database.
	workers: 2,
	timeout: 30_000,
	reporter: 'list',
	use: {
		// Edge is part of Windows, so no browser is downloaded.
		channel: process.platform === 'win32' ? 'msedge' : undefined,
		trace: 'off'
	},
	projects: [
		{ name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
		{ name: 'desktop', use: { viewport: { width: 1280, height: 800 } } }
	]
});
