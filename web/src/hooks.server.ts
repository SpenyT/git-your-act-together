import type { Handle } from '@sveltejs/kit/hooks';

// Runs only at build time, for the prerendered public pages. app.html carries a default title and
// description for the app shell; a page that sets its own in <svelte:head> would otherwise ship
// both, and browsers and search engines use the first. Keep the page's own.
export const handle: Handle = ({ event, resolve }) =>
	resolve(event, {
		transformPageChunk: ({ html }) =>
			html.split('<title>').length > 2
				? html.replace(/<title>[^<]*<\/title>/, '').replace(/<meta name="description"[^>]*>/, '')
				: html
	});
