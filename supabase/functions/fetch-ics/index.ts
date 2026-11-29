// Fetches a calendar's .ics address for the signed-in user, because browsers can't (Google,
// Outlook and others don't allow cross-site requests). Only https, never private networks,
// with a time and size limit. Only for signed-in users (checked below).
//
// The address is a secret, so it's only stored sealed (see seal.ts). Send { url } the first
// time and save the `sealed` that comes back; later refreshes send { sealed }. The response is
// { ics, sealed } and never echoes the address.
import { checkCalendarUrl, isPrivateIp } from './validate.ts';
import { importKey, open, seal } from './seal.ts';
import { callerId, cors, json, logFail } from '../_shared/auth.ts';

const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 10_000;

let key: Promise<CryptoKey> | undefined;
const calendarKey = () => (key ??= importKey(Deno.env.get('CALENDAR_KEY') ?? ''));

/** True if the host resolves to a private address (DNS rebinding: a public name pointing inside). */
async function resolvesPrivate(host: string): Promise<boolean> {
	if (/^[\d.]+$/.test(host) || host.includes(':')) return false; // an IP literal, already checked
	// ponytail: resolve-then-fetch leaves a short TOCTOU window; pin the resolved IP if Deno's fetch ever allows it
	const answers = await Promise.all(
		(['A', 'AAAA'] as const).map((t) => Deno.resolveDns(host, t).catch(() => [] as string[]))
	);
	return answers.flat().some(isPrivateIp);
}

Deno.serve(async (req) => {
	const started = performance.now();
	const fail = (status: number, error: string) => {
		logFail('fetch-ics', status, error, started); // the messages below never contain the address
		return json(req, status, { error });
	};
	if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
	if (req.method !== 'POST') return fail(405, 'Use POST.');
	const userId = await callerId(req);
	if (!userId) return fail(401, 'Sign in to subscribe to a calendar.');

	let k: CryptoKey;
	try {
		k = await calendarKey();
	} catch {
		key = undefined;
		return fail(500, 'Calendar subscriptions are not set up on the server.');
	}

	let input: unknown;
	try {
		const body = await req.json();
		input = typeof body?.sealed === 'string' && body.sealed.length < 4096 ? await open(body.sealed, userId, k) : body?.url;
	} catch {
		return fail(400, 'Send { "url": "…" } or a saved { "sealed": "…" }.');
	}
	if (typeof input !== 'string' || input.length > 2048) return fail(400, 'Send a calendar address.');
	const checked = checkCalendarUrl(input);
	if (!checked.ok) return fail(400, checked.reason);

	let res: Response;
	try {
		// redirects are followed by hand so each hop is checked too
		let url = checked.url;
		for (let hop = 0; ; hop++) {
			if (await resolvesPrivate(url.hostname)) return fail(400, 'That address points at a private network.');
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
	const ics = new TextDecoder().decode(new Uint8Array(await new Blob(chunks).arrayBuffer()));
	if (!ics.includes('BEGIN:VCALENDAR')) return fail(422, "That address didn't return a calendar (.ics).");
	return json(req, 200, { ics, sealed: await seal(checked.url.toString(), userId, k) });
});
