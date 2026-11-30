// "Connect Google Calendar": busy time straight from Google through the google-calendar Edge
// Function. Google's popup asks for availability and the calendar list only, never event
// details. Each Google calendar becomes its own row; the main one starts ticked, and the
// student ticks the others that should count.
import { callFunction, type Row } from './supabase.js';
import { data } from './state/data.svelte.js';
import { googleClientId, loadGis } from './gis.js';

const SCOPE = [
	'https://www.googleapis.com/auth/calendar.freebusy',
	'https://www.googleapis.com/auth/calendar.calendarlist.readonly'
].join(' ');

type Busy = [string, string][];
type Waiting = { resolve: (code: string) => void; reject: (e: Error) => void };

let codeClient: { requestCode(): void } | undefined;
let waiting: Waiting | undefined;

/**
 * Load Google's script ahead of the click: browsers block a popup opened after an await, so
 * the Connect button must be able to open it straight away.
 */
export async function prepareGoogle() {
	if (codeClient || !googleClientId) return;
	const accounts = await loadGis();
	codeClient = accounts.oauth2.initCodeClient({
		client_id: googleClientId,
		scope: SCOPE,
		ux_mode: 'popup',
		callback: (r: { code?: string; error?: string }) =>
			r.code
				? waiting?.resolve(r.code)
				: waiting?.reject(new Error(r.error === 'access_denied' ? 'Connecting was cancelled.' : "Google didn't connect. Try again.")),
		error_callback: (e: { type?: string }) =>
			waiting?.reject(new Error(e.type === 'popup_closed' ? 'Connecting was cancelled.' : "Couldn't open Google's window. Allow popups for this site."))
	});
}

async function minutes(busy: Busy) {
	const { busyByDay } = await import('./busy.js');
	return busyByDay(busy.map(([s, e]) => [new Date(s), new Date(e)]), data.today);
}

/** Open Google's popup and add (or update) a row per calendar. Call it straight from a click. */
export async function connectGoogle() {
	if (!codeClient) throw new Error('Google is still loading. Try again in a second.');
	const code = new Promise<string>((resolve, reject) => (waiting = { resolve, reject }));
	codeClient.requestCode();
	const { calendars } = await callFunction<{ calendars: { name: string; primary: boolean; sealed: string; busy: Busy }[] }>(
		'google-calendar',
		{ action: 'connect', code: await code },
		"Couldn't connect Google Calendar."
	);
	for (const c of calendars) {
		// connecting again updates the same calendars (and keeps which are ticked) instead of adding copies
		const same = data.calendars.find((r) => r.provider === 'google' && r.name === c.name);
		void data.saveCalendar({ name: c.name, url_sealed: c.sealed, provider: 'google', enabled: c.primary }, await minutes(c.busy), same?.id);
	}
	return { count: calendars.length };
}

/** Fetch a Google calendar's busy time again. */
export async function refreshGoogle(c: Row<'calendars'>) {
	const { busy } = await callFunction<{ busy: Busy }>('google-calendar', { action: 'refresh', sealed: c.url_sealed }, "Couldn't refresh that calendar.");
	void data.saveCalendar({ name: c.name, url_sealed: c.url_sealed, provider: 'google' }, await minutes(busy), c.id);
	return { name: c.name };
}

/** When the last Google calendar is removed, hand the access back to Google. Best effort. */
export async function disconnectGoogle(c: Row<'calendars'>) {
	if (data.calendars.some((r) => r.provider === 'google' && r.id !== c.id)) return;
	await callFunction('google-calendar', { action: 'disconnect', sealed: c.url_sealed }, '').catch(() => undefined);
}
