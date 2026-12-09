// A magic link signs in from tokens in the address (#access_token=…), which supabase-js reads and clears as it
// starts. That has to happen before the router reads the address: the router writes back the address it started
// from once the first page has loaded, and the tokens would stay in the history, with each reload signing in from
// them again (a round trip before any data).
export const init = async () => {
	if (!location.hash.includes('access_token=')) return; // any other visit: nothing to wait for, nothing loaded
	const { supabase } = await import('#lib/supabase.js');
	await supabase.auth.getSession();
};
