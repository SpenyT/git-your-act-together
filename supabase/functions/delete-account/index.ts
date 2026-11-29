// Deletes the signed-in user. Every table's user_id references auth.users with on delete
// cascade, so all of their data goes with them. Only the caller's own account, never another.
import { callerId, cors, json, logFail } from '../_shared/auth.ts';

Deno.serve(async (req) => {
	const started = performance.now();
	if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
	if (req.method !== 'POST') return json(req, 405, { error: 'Use POST.' });
	const id = await callerId(req);
	if (!id) return json(req, 401, { error: 'Sign in to delete your account.' });

	const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
	const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/admin/users/${id}`, {
		method: 'DELETE',
		headers: { Authorization: `Bearer ${key}`, apikey: key }
	});
	if (!res.ok) {
		logFail('delete-account', 502, `auth admin answered ${res.status}`, started);
		return json(req, 502, { error: "Couldn't delete your account. Try again in a minute." });
	}
	return json(req, 200, { deleted: true });
});
