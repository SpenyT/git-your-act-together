// Busy time from an .ics calendar: busy minutes per local day within a window.
// ical.js does the hard parts of RFC 5545 (recurrence rules, exceptions, timezones).
import ICAL from 'ical.js';
import { addDays, localDate, parseDay } from './date.js';

export interface BusyResult {
	/** The calendar's own name (X-WR-CALNAME), if it has one. */
	name: string | null;
	/** "YYYY-MM-DD" → busy minutes (1440 for all-day), within the window only. */
	byDate: Record<string, number>;
	/** Event occurrences counted inside the window. */
	occurrences: number;
}

/** How far ahead busy time is imported. */
export const BUSY_DAYS = 180;
const MAX_OCCURRENCES = 20_000;

/**
 * Parse calendar text and total each day's busy minutes from `from` for `days` days.
 * Cancelled events and events marked free (TRANSP:TRANSPARENT) don't count; overlapping
 * events count once; events crossing midnight are split across days.
 * Throws a readable Error when the text isn't a calendar.
 */
export function parseBusy(text: string, from: string, days = BUSY_DAYS): BusyResult {
	let root: ICAL.Component;
	try {
		root = new ICAL.Component(ICAL.parse(text));
	} catch {
		throw new Error("That file isn't a calendar (.ics) file.");
	}
	if (root.name !== 'vcalendar') throw new Error("That file isn't a calendar (.ics) file.");
	for (const tz of root.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(new ICAL.Timezone(tz));

	const windowStart = parseDay(from);
	const windowEnd = parseDay(addDays(from, days));
	const intervals = new Map<string, [number, number][]>(); // date → [startMin, endMin) within the day
	const allDay = new Set<string>();
	let occurrences = 0;

	const busy = (e: ICAL.Event) =>
		(e.component.getFirstPropertyValue('status') as string | null)?.toUpperCase() !== 'CANCELLED' &&
		(e.component.getFirstPropertyValue('transp') as string | null)?.toUpperCase() !== 'TRANSPARENT';

	function add(start: ICAL.Time, end: ICAL.Time | null) {
		if (start.isDate) {
			// all-day: DTEND is exclusive; a missing end means one day
			const first = localDate(new Date(start.year, start.month - 1, start.day));
			const last = end ? addDays(localDate(new Date(end.year, end.month - 1, end.day)), -1) : first;
			for (let d = first; d <= last; d = addDays(d, 1)) allDay.add(d);
			occurrences++;
			return;
		}
		const s = start.toJSDate();
		const e = end ? end.toJSDate() : s;
		if (e <= windowStart || s >= windowEnd || e <= s) return;
		occurrences++;
		// split across local days
		for (let day = localDate(s); parseDay(day) < e; day = addDays(day, 1)) {
			const d0 = parseDay(day).getTime();
			const d1 = parseDay(addDays(day, 1)).getTime();
			const a = Math.max(s.getTime(), d0);
			const b = Math.min(e.getTime(), d1);
			if (b > a) {
				const list = intervals.get(day) ?? [];
				list.push([(a - d0) / 60000, (b - d0) / 60000]);
				intervals.set(day, list);
			}
		}
	}

	// Recurring series and their edited instances (RECURRENCE-ID) are linked before expanding.
	const events = root.getAllSubcomponents('vevent').map((c) => new ICAL.Event(c));
	const masters = new Map<string, ICAL.Event>();
	for (const e of events) if (!e.isRecurrenceException()) masters.set(e.uid, e);
	for (const e of events) if (e.isRecurrenceException()) masters.get(e.uid)?.relateException(e);

	for (const ev of masters.values()) {
		if (!ev.isRecurring()) {
			if (busy(ev)) add(ev.startDate, ev.endDate);
			continue;
		}
		const it = ev.iterator();
		for (let t = it.next(); t && occurrences < MAX_OCCURRENCES; t = it.next()) {
			if (t.toJSDate() >= windowEnd) break;
			const o = ev.getOccurrenceDetails(t);
			if (busy(o.item)) add(o.startDate, o.endDate);
		}
	}

	const byDate: Record<string, number> = {};
	for (const [day, list] of intervals) {
		// union overlapping intervals so double-booked time counts once
		list.sort((x, y) => x[0] - y[0]);
		let total = 0;
		let [cs, ce] = list[0];
		for (const [s, e] of list.slice(1)) {
			if (s <= ce) ce = Math.max(ce, e);
			else {
				total += ce - cs;
				[cs, ce] = [s, e];
			}
		}
		total += ce - cs;
		byDate[day] = Math.min(1440, Math.round(total));
	}
	for (const day of allDay) byDate[day] = 1440;
	for (const day of Object.keys(byDate)) {
		const t = parseDay(day);
		if (t < windowStart || t >= windowEnd || !byDate[day]) delete byDate[day];
	}

	return { name: (root.getFirstPropertyValue('x-wr-calname') as string | null) || null, byDate, occurrences };
}
