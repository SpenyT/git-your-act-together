// Fetches a calendar's .ics address for the signed-in user, because browsers can't (Google,
// Outlook and others don't allow cross-site requests). Only https, never private networks,
// with a time and size limit. Only for signed-in users (checked below).
import { checkCalendarUrl } from './validate.ts';

const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
const cors = {
	'Access-Control-Allow-Origin': '*',
	'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
};
const fail = (status: number, error: string) =>
	new Response(JSON.stringify({ error }), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

/**
 * Signed-in users only. The gateway's verify_jwt lets the public publishable key (sb_publishable_…)
 * through, so ask Auth who the caller is: only a real user session passes.
 */
async function signedIn(req: Request): Promise<boolean> {
	const auth = req.headers.get('authorization');
	if (!auth?.startsWith('Bearer ')) return false;
	const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, {
		headers: { Authorization: auth, apikey: Deno.env.get('SUPABASE_ANON_KEY') ?? '' }
	});
	return res.ok;
}

Deno.serve(async (req) => {
	if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
	if (req.method !== 'POST') return fail(405, 'Use POST.');
	if (!(await signedIn(req))) return fail(401, 'Sign in to subscribe to a calendar.');

	let input: unknown;
	try {
		input = (await req.json())?.url;
	} catch {
		return fail(400, 'Send { "url": "…" }.');
	}
	if (typeof input !== 'string' || input.length > 2048) return fail(400, 'Send a calendar address.');
	const checked = checkCalendarUrl(input);
	if (!checked.ok) return fail(400, checked.reason);

	let res: Response;
	try {
		// redirects are followed by hand so each hop is checked too
		let url = checked.url;
		for (let hop = 0; ; hop++) {
			res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: 'text/calendar, text/plain;q=0.9' } });
			const next = res.headers.get('location');
			if (res.status < 300 || res.status >= 400 || !next) break;
			if (hop >= 4) return fail(502, 'That address redirects too many times.');
			const again = checkCalendarUrl(new URL(next, url).toString());
			if (!again.ok) return fail(400, `That address redirects somewhere not allowed: ${again.reason}`);
			url = again.url;
		}
	} catch (e) {
		const timedOut = e instanceof DOMException && e.name === 'TimeoutError';
		return fail(502, timedOut ? "The calendar didn't answer in time." : "Couldn't reach that address.");
	}
	if (!res.ok) return fail(502, `The calendar server answered ${res.status}. Check the address is the calendar's secret .ics link.`);
	if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) return fail(413, 'That calendar is too large.');

	// read with a hard cap, in case content-length was missing or wrong
	const reader = res.body!.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.length;
		if (size > MAX_BYTES) {
			await reader.cancel();
			return fail(413, 'That calendar is too large.');
		}
		chunks.push(value);
	}
	const text = new TextDecoder().decode(new Uint8Array(await new Blob(chunks).arrayBuffer()));
	if (!text.includes('BEGIN:VCALENDAR')) return fail(422, "That address didn't return a calendar (.ics).");
	return new Response(text, { headers: { ...cors, 'Content-Type': 'text/calendar; charset=utf-8' } });
});
