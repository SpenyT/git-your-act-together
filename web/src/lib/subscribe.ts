import { m } from './paraglide/messages.js';
// Calendar subscriptions: fetch a calendar's .ics address through the fetch-ics Edge Function
// (browsers can't fetch them directly), turn it into busy time, and keep it fresh.
// The address is a secret, so only the function's sealed copy is stored (see _shared/seal.ts);
// the plain address lives in memory just long enough to subscribe.
import { callFunction, type Row } from './supabase.js';
import { data } from './state/data.svelte.js';

/** Subscriptions older than this refresh in the background when the app opens. */
const STALE_MS = 6 * 60 * 60 * 1000;

/** A new address the student typed, or a saved subscription's sealed one. */
export type Source = { url: string } | { sealed: string };

/** The calendar text and the sealed address to save, or an Error with a message fit to show. */
export const fetchCalendar = (source: Source) =>
	callFunction<{ ics: string; sealed: string }>('fetch-ics', source, m.calendar_err_fetch());

/** How a saved link subscription is refreshed: its sealed address, or a legacy plain one (sealed on refresh). */
export const sourceOf = (c: Row<'calendars'>): Source | null =>
	c.provider ? null : c.url_sealed ? { sealed: c.url_sealed } : c.url ? { url: c.url } : null;

/** Subscribe to (or, with `replaceId`, refresh) a calendar. Returns its name and busy days. */
export async function subscribe(source: Source, replaceId?: string) {
	const { parseBusy } = await import('./busy.js'); // ical.js loads only when needed
	const { ics, sealed } = await fetchCalendar(source);
	const r = parseBusy(ics, data.today);
	const prev = replaceId ? data.calendars.find((c) => c.id === replaceId) : undefined;
	const name = prev?.name ?? r.name ?? ('url' in source ? new URL(source.url.replace(/^webcals?:/i, 'https:')).hostname : m.calendar_default_name());
	// subscribing again to a calendar already there replaces it rather than adding a copy
	const same = replaceId ?? data.calendars.find((c) => sourceOf(c) && c.name === name)?.id;
	void data.saveCalendar({ name, url_sealed: sealed }, r.byDate, same);
	return { name, days: Object.keys(r.byDate).length, replaced: !!same };
}

/** Quietly refresh subscriptions and Google calendars that haven't synced for a while. Errors keep the old busy time. */
export async function refreshStale() {
	const stale = data.calendars.filter((c) => c.enabled && Date.now() - Date.parse(c.synced_at ?? '') > STALE_MS);
	for (const c of stale) {
		if (c.provider === 'google') {
			const { refreshGoogle } = await import('./google-calendar.js');
			await refreshGoogle(c).catch(() => undefined);
		} else if (sourceOf(c)) await subscribe(sourceOf(c)!, c.id).catch(() => undefined);
	}
}
