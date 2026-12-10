import { redirect } from '@sveltejs/kit';
import { initEngine } from '#lib/engine/index.js';
import { supabase } from '#lib/supabase.js';
import { data } from '#lib/state/data.svelte.js';
import { vault } from '#lib/state/vault.svelte.js';
import { copy } from '#lib/copy.js';
import { takeConsentReturn } from '#lib/oauth-return.js';

// Guard for everything inside (app). getSession() also completes a magic-link
// sign-in: supabase-js exchanges the ?code= in the URL before resolving.
export const load = async ({ url, fetch }) => {
	const {
		data: { session }
	} = await supabase.auth.getSession();
	// A bare visit to the home page gets the landing page; anything else (deep links, a sign-in
	// link that didn't work) goes straight to sign-in.
	if (!session) {
		await Promise.all([vault.forgetAll(), copy.clear()]);
		redirect(307, url.pathname === '/' && !url.search ? '/welcome' : '/login');
	}
	// Signed in because an assistant asked to connect: carry on to its consent page.
	const consent = takeConsentReturn();
	if (consent) redirect(307, consent);
	// The slow part is not awaited, so the app's frame (nav, skeleton) paints at once; the layout
	// waits on `ready` and shows the pages when `data.loaded`. Resolves false if another device
	// ended this session.
	// The planner and the passphrase hashing run in WASM; only signed-in visitors need to fetch it.
	const ready = (async () => {
		// The data, the engine and the vault are fetched side by side: the data needs only the session, and is
		// decrypted and planned once the other two are in.
		const rows = data.fetch();
		rows.catch(() => undefined); // unused if the vault asks first; start() reports its own failure
		// Optional encryption: the first sign-in asks about it, and a locked account asks for its
		// passphrase. The layout shows that screen and starts the data itself once it's answered.
		const engine = initEngine(fetch);
		// the last visit's data shows as soon as the engine can plan it, while the vault is checked with the server
		const shown = engine.then(() => data.showCopy(session.user.id)).catch(() => undefined); // the engine reports its own failure below
		await Promise.all([engine, vault.init(session.user.id)]);
		if (vault.revoked || vault.gated) {
			await shown;
			data.hideCopy();
		}
		if (vault.revoked) {
			await copy.clear();
			return false;
		}
		if (!vault.gated) await data.start(session.user.id, rows);
		return true;
	})();
	ready.catch(() => undefined); // the layout reports it; this only keeps it from being "unhandled" before then
	return { session, ready };
};
