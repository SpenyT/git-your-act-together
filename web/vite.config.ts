/// <reference types="vitest/config" />
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
	// The Supabase project the build talks to (API over https, live sync over wss).
	type Host = `${string}://${string}.${string}`;
	const api = (loadEnv(mode, '.', 'VITE_').VITE_SUPABASE_URL || 'http://127.0.0.1:54321') as Host;
	const ws = api.replace(/^http/, 'ws') as Host;

	return {
		// ical.js is only imported lazily (calendar import); pre-bundle it so the dev server doesn't
		// discover it mid-session and reload every open page.
		optimizeDeps: { include: ['ical.js'] },
		// vitest stubs CSS to empty; scrollbar.test.ts reads app.css as text.
		test: { css: { include: [/app\.css/] } },
		plugins: [
			// Translations: messages/{locale}.json compile to typed functions in src/lib/paraglide.
			// Locale = the saved choice, else the browser's language, else English. Adding a language is
			// a new messages file plus its code in project.inlang/settings.json (see messages/README.md).
			paraglideVitePlugin({
				project: './project.inlang',
				outdir: './src/lib/paraglide',
				strategy: ['localStorage', 'preferredLanguage', 'baseLocale'],
				disableAsyncLocalStorage: true, // client-only SPA: no server rendering
				// One module per message tree-shakes best in production; in dev that means hundreds of
				// tiny modules per page load, so bundle per locale there.
				outputStructure: mode === 'production' ? 'message-modules' : 'locale-modules'
			}),
			tailwindcss(),
			sveltekit({
				compilerOptions: {
					// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
					runes: ({ filename }) =>
						filename.split(/[/\\]/).includes('node_modules') ? undefined : true
				},
				// Client-only SPA: every route falls back to index.html.
				adapter: adapter({ fallback: 'index.html' }),
				// The app's stylesheet goes inside the HTML, not in a file: a linked stylesheet holds back the first
				// paint (the splash included) until it arrives. CSP allows inline styles already (style-src below).
				inlineStyleThreshold: 32_000,
				// Check every minute for a newer deploy; once there is one, the next click loads the page
				// fresh instead of asking for code that the new deploy no longer has.
				version: { pollInterval: 60_000 },
				// Content-Security-Policy: only our own scripts (SvelteKit hashes its inline bootstrap),
				// plus Google sign-in, Cloudflare's captcha, cookieless analytics. The rest of the
				// headers are in static/_headers.
				csp: {
					mode: 'hash',
					directives: {
						'default-src': ['self'],
						'script-src': [
							'self',
							'wasm-unsafe-eval', // the planner engine
							'https://accounts.google.com/gsi/client',
							'https://challenges.cloudflare.com',
							'https://static.cloudflareinsights.com'
						],
						// Svelte writes style attributes and Google's button injects styles
						'style-src': ['self', 'unsafe-inline', 'https://accounts.google.com/gsi/style'],
						'connect-src': ['self', api, ws, 'https://accounts.google.com/gsi/', 'https://cloudflareinsights.com'],
						'frame-src': ['https://accounts.google.com/gsi/', 'https://challenges.cloudflare.com'],
						'img-src': ['self', 'data:'],
						'font-src': ['self'],
						'object-src': ['none'],
						'base-uri': ['self'],
						'form-action': ['self']
					}
				}
			})
		]
	};
});
