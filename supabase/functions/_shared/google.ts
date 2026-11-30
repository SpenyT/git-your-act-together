// Google Calendar access for one user: only availability (free/busy) and the list of their
// calendars, never event details. The refresh token is the long-lived secret; it's only ever
// stored sealed together with the calendar id (see seal.ts), and access tokens live in memory
// for one request.
import { open } from './seal.ts';

export const SCOPES = {
	freebusy: 'https://www.googleapis.com/auth/calendar.freebusy',
	list: 'https://www.googleapis.com/auth/calendar.calendarlist.readonly'
};

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://www.googleapis.com/calendar/v3';

/** What a Google calendar row's url_sealed holds, once opened. */
export interface GoogleSecret {
	rt: string; // refresh token
	cal: string; // calendar id
}

/** A failure with a message fit to show the student, and the status to answer with. */
export class GoogleError extends Error {
	constructor(
		public status: number,
		message: string
	) {
		super(message);
	}
}

const REVOKED = new GoogleError(401, 'Google Calendar access was removed. Connect it again.');

async function token(params: Record<string, string>) {
	const res = await fetch(TOKEN_URL, {
		method: 'POST',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({
			client_id: Deno.env.get('GOOGLE_CLIENT_ID') ?? '',
			client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET') ?? '',
			...params
		})
	});
	const body = (await res.json().catch(() => ({}))) as Record<string, string>;
	if (res.ok) return body;
	if (body.error === 'invalid_grant') throw REVOKED;
	throw new GoogleError(502, "Google didn't accept the sign-in. Try connecting again.");
}

/** Exchange the one-time code from the browser's popup (redirect_uri "postmessage"). */
export async function exchangeCode(code: string) {
	const t = await token({ code, grant_type: 'authorization_code', redirect_uri: 'postmessage' });
	if (!t.refresh_token) throw new GoogleError(502, "Google didn't grant lasting access. Try connecting again.");
	return { refresh: t.refresh_token, access: t.access_token, scopes: (t.scope ?? '').split(' ') };
}

export const accessToken = async (refresh: string) =>
	(await token({ refresh_token: refresh, grant_type: 'refresh_token' })).access_token;

async function api(access: string, path: string, init: RequestInit = {}) {
	const res = await fetch(API + path, {
		...init,
		headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
		signal: AbortSignal.timeout(10_000)
	});
	if (res.status === 401) throw REVOKED;
	if (res.status === 403) throw new GoogleError(403, "Google Calendar didn't allow that right now. Try again later, or connect it again.");
	if (!res.ok) throw new GoogleError(502, `Google Calendar answered ${res.status}. Try again in a minute.`);
	return res.json();
}

/** The calendars the student can see availability for (ponytail: first 50, one page). */
export async function listCalendars(access: string): Promise<{ id: string; name: string; primary: boolean }[]> {
	const r = await api(access, '/users/me/calendarList?minAccessRole=freeBusyReader&maxResults=50');
	return (r.items ?? [])
		.filter((c: { deleted?: boolean }) => !c.deleted)
		.map((c: { id: string; summary?: string; summaryOverride?: string; primary?: boolean }) => ({
			id: c.id,
			name: (c.summaryOverride || c.summary || 'Google Calendar').slice(0, 200),
			primary: !!c.primary
		}));
}

const DAY = 86_400_000;
const DAYS = 181; // the app imports 180 days of busy time; one extra covers time zones
const CHUNK = 60; // ponytail: freeBusy's range limit isn't documented; 60-day windows stay well inside it

/** Busy [start, end] ISO intervals per calendar id, from yesterday for DAYS days. */
export async function freeBusy(access: string, ids: string[]): Promise<Record<string, [string, string][]>> {
	const out: Record<string, [string, string][]> = Object.fromEntries(ids.map((id) => [id, []]));
	const from = Date.now() - DAY;
	for (let d = 0; d < DAYS; d += CHUNK) {
		const r = await api(access, '/freeBusy', {
			method: 'POST',
			body: JSON.stringify({
				timeMin: new Date(from + d * DAY).toISOString(),
				timeMax: new Date(from + Math.min(d + CHUNK, DAYS) * DAY).toISOString(),
				items: ids.map((id) => ({ id }))
			})
		});
		for (const id of ids)
			for (const b of r.calendars?.[id]?.busy ?? []) out[id].push([b.start, b.end]);
	}
	return out;
}

/** Revoke the student's grant (every calendar sharing the token). Best effort: never throws. */
export async function revoke(refresh: string) {
	await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(refresh)}`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
	}).catch(() => undefined);
}

/** Open a Google calendar row's sealed secret, or throw a 400 if it isn't one. */
export async function openSecret(sealed: unknown, userId: string, k: CryptoKey): Promise<GoogleSecret> {
	try {
		if (typeof sealed !== 'string' || sealed.length > 4096) throw 0;
		const s = JSON.parse(await open(sealed, userId, k));
		if (typeof s?.rt !== 'string' || typeof s?.cal !== 'string') throw 0;
		return s;
	} catch {
		throw new GoogleError(400, "That isn't a connected Google calendar.");
	}
}
