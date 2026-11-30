// "Connect Google Calendar": busy time straight from Google, with no link to copy. Only
// availability and the list of calendars are read (see _shared/google.ts), never event details.
//
// POST { action: 'connect', code }  → { calendars: [{ name, primary, sealed, busy }] }
//   code is the one-time code from Google's popup in the browser. One entry per calendar; the
//   browser saves each as its own row, so the student ticks which count.
// POST { action: 'refresh', sealed } → { busy }
// POST { action: 'disconnect', sealed } → { ok: true }   (revokes the grant; best effort)
//
// busy is [start, end] ISO intervals; the browser turns them into minutes per local day.
import { seal } from '../_shared/seal.ts';
import { calendarKey, callerId, cors, json, logFail } from '../_shared/auth.ts';
import { accessToken, exchangeCode, freeBusy, GoogleError, listCalendars, openSecret, revoke, SCOPES } from '../_shared/google.ts';

Deno.serve(async (req) => {
	const started = performance.now();
	const fail = (status: number, error: string) => {
		logFail('google-calendar', status, error, started); // messages never contain tokens or ids
		return json(req, status, { error });
	};
	if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
	if (req.method !== 'POST') return fail(405, 'Use POST.');
	const userId = await callerId(req);
	if (!userId) return fail(401, 'Sign in to connect Google Calendar.');
	const k = await calendarKey();
	if (!k || !Deno.env.get('GOOGLE_CLIENT_SECRET')) return fail(500, 'Google Calendar is not set up on the server.');

	let body: { action?: string; code?: unknown; sealed?: unknown };
	try {
		body = await req.json();
	} catch {
		return fail(400, 'Send { "action": … }.');
	}

	try {
		if (body.action === 'connect') {
			if (typeof body.code !== 'string' || body.code.length > 2048) return fail(400, 'Send the code from Google.');
			const g = await exchangeCode(body.code);
			if (!g.scopes.includes(SCOPES.freebusy)) {
				await revoke(g.refresh);
				return fail(403, 'Allow Google to show your availability, or the app has nothing to read.');
			}
			// with the list permission unticked on Google's screen, fall back to the main calendar
			const cals = g.scopes.includes(SCOPES.list)
				? await listCalendars(g.access)
				: [{ id: 'primary', name: 'Google Calendar', primary: true }];
			const busy = await freeBusy(g.access, cals.map((c) => c.id));
			const calendars = await Promise.all(
				cals.map(async (c) => ({
					name: c.name,
					primary: c.primary,
					sealed: await seal(JSON.stringify({ rt: g.refresh, cal: c.id }), userId, k),
					busy: busy[c.id]
				}))
			);
			return json(req, 200, { calendars });
		}

		if (body.action === 'refresh') {
			const s = await openSecret(body.sealed, userId, k);
			const busy = await freeBusy(await accessToken(s.rt), [s.cal]);
			return json(req, 200, { busy: busy[s.cal] });
		}

		if (body.action === 'disconnect') {
			const s = await openSecret(body.sealed, userId, k);
			await revoke(s.rt);
			return json(req, 200, { ok: true });
		}

		return fail(400, 'Unknown action.');
	} catch (e) {
		if (e instanceof GoogleError) return fail(e.status, e.message);
		const timedOut = e instanceof DOMException && e.name === 'TimeoutError';
		return fail(502, timedOut ? "Google Calendar didn't answer in time." : "Couldn't reach Google Calendar.");
	}
});
