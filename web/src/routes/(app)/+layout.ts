import { redirect } from '@sveltejs/kit';
import { initEngine } from '#lib/engine/index.js';
import { supabase } from '#lib/supabase.js';
import { data } from '#lib/state/data.svelte.js';
import { vault } from '#lib/state/vault.svelte.js';
import { takeConsentReturn } from '#lib/oauth-return.js';

// Guard for everything inside (app). getSession() also completes a magic-link
// sign-in: supabase-js exchanges the ?code= in the URL before resolving.
export const load = async ({ url }) => {
	const {
		data: { session }
	} = await supabase.auth.getSession();
	// A bare visit to the home page gets the landing page; anything else (deep links, a sign-in
	// link that didn't work) goes straight to sign-in.
	if (!session) {
		await vault.forgetAll();
		redirect(307, url.pathname === '/' && !url.search ? '/welcome' : '/login');
	}
	// Signed in because an assistant asked to connect: carry on to its consent page.
	const consent = takeConsentReturn();
	if (consent) redirect(307, consent);
	// The planner and the passphrase hashing run in WASM; only signed-in visitors need to fetch it.
	await initEngine();
	// Optional encryption: the first sign-in asks about it, and a locked account asks for its
	// passphrase. The layout shows that screen and starts the data itself once it's answered.
	await vault.init(session.user.id);
	if (vault.revoked) redirect(307, '/login?revoked'); // another device ended this session
	if (!vault.gated) await data.start(session.user.id);
	return { session };
};
