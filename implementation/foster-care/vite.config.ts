import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { createLogger } from 'vite';
import { defineConfig } from 'vitest/config';
import { withoutQueries } from './scripts/private-logger.ts';

export default defineConfig({
	plugins: [
		sveltekit({
			adapter: adapter(),
			csp: {
				mode: 'nonce',
				directives: {
					'default-src': ['self'],
					'script-src': ['self'],
					'style-src': ['self'],
					// One exception, by hash: SvelteKit's hidden announcer, which tells screen
					// readers that the page changed. Without its style, the text becomes visible.
					'style-src-attr': ['unsafe-hashes', 'sha256-S8qMpvofolR8Mpjy4kQvEm7m1q8clzU4dfDH0AmvZjo='],
					// blob: is a photo the person just chose, shown before it is sent.
					'img-src': ['self', 'blob:'],
					'connect-src': ['self'],
					'form-action': ['self'],
					'frame-ancestors': ['none'],
					'base-uri': ['none'],
					'object-src': ['none']
				}
			}
		})
	],
	customLogger: withoutQueries(createLogger()),
	// Sign-in depends on this exact address, so another port is never used instead.
	server: { host: 'localhost', port: 5173, strictPort: true },
	test: {
		include: ['tests/unit/**/*.test.ts'],
		globalSetup: ['tests/support/global-database.ts'],
		testTimeout: 30_000,
		hookTimeout: 60_000
	}
});
