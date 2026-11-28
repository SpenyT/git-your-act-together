import { initEngine } from '#lib/engine/index.js';

// Client-only app: the engine is WASM and data comes from Supabase with the user's session.
export const ssr = false;
export const prerender = false;

export const load = async () => {
	await initEngine();
};
