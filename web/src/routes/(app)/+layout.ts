import { redirect } from '@sveltejs/kit';
import { supabase } from '#lib/supabase.js';
import { data } from '#lib/state/data.svelte.js';

// Guard for everything inside (app). getSession() also completes a magic-link
// sign-in: supabase-js exchanges the ?code= in the URL before resolving.
export const load = async ({ url }) => {
	const {
		data: { session }
	} = await supabase.auth.getSession();
	// A bare visit to the home page gets the landing page; anything else (deep links, a sign-in
	// link that didn't work) goes straight to sign-in.
	if (!session) redirect(307, url.pathname === '/' && !url.search ? '/welcome' : '/login');
	await data.load(session.user.id);
	data.subscribe(); // live sync with other open devices and tabs
	void import('#lib/subscribe.js').then((m) => m.refreshStale()); // calendar subscriptions, in the background
	return { session };
};
