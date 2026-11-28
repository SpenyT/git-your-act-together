import { redirect } from '@sveltejs/kit';
import { supabase } from '#lib/supabase.js';

// Guard for everything inside (app). getSession() also completes a magic-link
// sign-in: supabase-js exchanges the ?code= in the URL before resolving.
export const load = async () => {
	const {
		data: { session }
	} = await supabase.auth.getSession();
	if (!session) redirect(307, '/login');
	return { session };
};
