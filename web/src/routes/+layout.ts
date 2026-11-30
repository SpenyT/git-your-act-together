import { initEngine } from '#lib/engine/index.js';

// Client-only app: the engine is WASM and data comes from Supabase with the user's session.
// The public pages (welcome, privacy, terms) opt back in to prerendering so crawlers get HTML.
export const ssr = false;
export const prerender = false;

export const load = async () => {
	if (typeof window !== 'undefined') await initEngine(); // not while prerendering
};
