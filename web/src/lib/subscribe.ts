// Calendar subscriptions: fetch a calendar's .ics address through the fetch-ics Edge Function
// (browsers can't fetch them directly), turn it into busy time, and keep it fresh.
import { supabase } from './supabase.js';
import { data } from './state/data.svelte.js';

/** Subscriptions older than this refresh in the background when the app opens. */
const STALE_MS = 6 * 60 * 60 * 1000;

/** The calendar text at `url`, or an Error with a message fit to show. */
export async function fetchCalendar(url: string): Promise<string> {
	const { data: body, error } = await supabase.functions.invoke<string>('fetch-ics', { body: { url } });
	if (error) {
		let message = "Couldn't fetch that calendar.";
		try {
			message = (await error.context.json()).error ?? message;
		} catch {
			/* not our JSON error: keep the generic message */
		}
		throw new Error(message);
	}
	return body ?? '';
}

/** Subscribe to (or, with `replaceId`, refresh) a calendar by address. Returns its name and busy days. */
export async function subscribe(url: string, replaceId?: string) {
	const { parseBusy } = await import('./busy.js'); // ical.js loads only when needed
	const r = parseBusy(await fetchCalendar(url), data.today);
	const prev = replaceId ? data.calendars.find((c) => c.id === replaceId) : undefined;
	const name = prev?.name ?? r.name ?? new URL(url.replace(/^webcals?:/i, 'https:')).hostname;
	void data.saveCalendar({ name, url }, r.byDate, replaceId);
	return { name, days: Object.keys(r.byDate).length };
}

/** Quietly refresh subscriptions that haven't synced for a while. Errors keep the old busy time. */
export async function refreshStale() {
	const stale = data.calendars.filter((c) => c.url && c.enabled && Date.now() - Date.parse(c.synced_at ?? '') > STALE_MS);
	for (const c of stale) await subscribe(c.url!, c.id).catch(() => undefined);
}
