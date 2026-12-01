// Deletes the signed-in user. Every table's user_id references auth.users with on delete
// cascade, so all of their data goes with them. Only the caller's own account, never another.
import { calendarKey, callerId, cors, json, logFail } from '../_shared/auth.ts';
import { openSecret, revoke } from '../_shared/google.ts';

Deno.serve(async (req) => {
	const started = performance.now();
	if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
	if (req.method !== 'POST') return json(req, 405, { error: 'Use POST.' });
	const id = await callerId(req);
	if (!id) return json(req, 401, { error: 'Sign in to delete your account.' });

	const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
	const base = Deno.env.get('SUPABASE_URL');

	// Hand back any Google Calendar access first, so the grant doesn't outlive the account.
	// Best effort: a failure here never blocks deleting the account.
	try {
		const k = await calendarKey();
		const rows = await fetch(`${base}/rest/v1/calendars?select=url_sealed&provider=eq.google&user_id=eq.${id}&limit=50`, {
			headers: { Authorization: `Bearer ${key}`, apikey: key }
		}).then((r) => (r.ok ? (r.json() as Promise<{ url_sealed: string }[]>) : []));
		if (k && rows.length) {
			const tokens = new Set(await Promise.all(rows.map((r) => openSecret(r.url_sealed, id, k).then((s) => s.rt, () => ''))));
			await Promise.all([...tokens].filter(Boolean).map(revoke));
		}
	} catch {
		logFail('delete-account', 0, 'google revoke skipped', started);
	}

	const res = await fetch(`${base}/auth/v1/admin/users/${id}`, {
		method: 'DELETE',
		headers: { Authorization: `Bearer ${key}`, apikey: key }
	});
	if (!res.ok) {
		logFail('delete-account', 502, `auth admin answered ${res.status}`, started);
		return json(req, 502, { error: "Couldn't delete your account. Try again in a minute." });
	}
	return json(req, 200, { deleted: true });
});
