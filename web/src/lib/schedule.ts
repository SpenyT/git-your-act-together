// Class schedule import: the copyable AI prompt, validation of the pasted reply, and expanding
// weekly classes into busy minutes per day (the same shape as an imported .ics calendar).
// Pure functions; the component owns state and saving.
import { addDays, daysBetween, parseDay } from './date.js';

export interface ClassBlock {
	code: string;
	name: string | null;
	type: string;
	/** 0 = Sunday, as Date.getDay(). */
	day: number;
	/** Minutes after midnight. */
	start: number;
	end: number;
	every_weeks: 1 | 2;
	/** First meeting; for every_weeks 2 it sets which weeks. */
	first_date: string | null;
}
export interface Schedule {
	term_start: string | null;
	term_end: string | null;
	classes: ClassBlock[];
}

/** The prompt a student pastes into any AI chatbot with a screenshot or the HTML of their timetable. */
export function schedulePrompt(today: string): string {
	return `You are reading a university student's weekly class timetable (a screenshot, or the HTML of the timetable page).
List every class meeting that repeats each week.

Reply with ONLY one JSON code block in exactly this shape:
{
  "term_start": "2026-09-02",
  "term_end": "2026-12-08",
  "classes": [
    { "code": "SOEN 384", "name": null, "type": "LEC", "day": "Mon", "start": "08:45", "end": "10:00", "every_weeks": 1, "first_date": null }
  ]
}

Rules:
- One entry per meeting time: a lecture on Monday and Wednesday is two entries.
- code: the course code as shown (e.g. "SOEN 384"). name: the course title if shown, else null.
- type: LEC, TUT, LAB, SEM or whatever the timetable shows.
- day: Mon, Tue, Wed, Thu, Fri, Sat or Sun. start and end: 24-hour HH:MM.
- every_weeks: 2 only if the timetable shows it meets every other week, else 1. first_date (YYYY-MM-DD): a date it meets on, if known, else null.
- term_start and term_end: YYYY-MM-DD if the page shows the term's dates, else null. Today is ${today}.
- If I give several weeks, merge them: list each repeating meeting once.
- Do not invent anything.

Timetable:
`;
}

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const time = (v: unknown) => {
	const m = typeof v === 'string' ? /^(\d{1,2}):(\d{2})$/.exec(v.trim()) : null;
	return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null;
};
const date = (v: unknown) => (typeof v === 'string' && DATE.test(v) && !isNaN(parseDay(v).getTime()) ? v : null);
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** Validate a pasted AI reply (code fences and chatter around the JSON are fine). Throws a readable Error. */
export function parseSchedule(reply: string): Schedule {
	const a = reply.indexOf('{');
	const b = reply.lastIndexOf('}');
	let raw: unknown;
	try {
		raw = JSON.parse(reply.slice(a, b + 1));
	} catch {
		throw new Error("That reply doesn't contain the JSON block. Copy the AI's whole answer and paste it again.");
	}
	const r = raw as { term_start?: unknown; term_end?: unknown; classes?: unknown };
	if (!Array.isArray(r?.classes) || !r.classes.length) throw new Error('The reply has no classes in it.');

	const problems: string[] = [];
	const classes: ClassBlock[] = [];
	r.classes.forEach((c: Record<string, unknown>, i) => {
		const where = `Class ${i + 1}${typeof c?.code === 'string' ? ` (${c.code})` : ''}`;
		const code = text(c?.code);
		const day = typeof c?.day === 'string' ? DAYS.indexOf(c.day.trim().slice(0, 3).toLowerCase()) : -1;
		const start = time(c?.start);
		const end = time(c?.end);
		if (!code) return problems.push(`${where}: missing course code.`);
		if (day < 0) return problems.push(`${where}: day should be Mon to Sun.`);
		if (start === null || end === null) return problems.push(`${where}: start and end should be times like 08:45.`);
		if (end <= start) return problems.push(`${where}: ends before it starts.`);
		classes.push({
			code,
			name: text(c.name),
			type: text(c.type) ?? '',
			day,
			start,
			end,
			every_weeks: c.every_weeks === 2 ? 2 : 1,
			first_date: date(c.first_date)
		});
	});
	if (problems.length) throw new Error(problems.slice(0, 3).join(' ') + (problems.length > 3 ? ` (+${problems.length - 3} more)` : ''));
	return { term_start: date(r.term_start), term_end: date(r.term_end), classes };
}

/** Total minutes covered by [start, end) intervals, counting overlaps once. */
export function unionMinutes(list: [number, number][]): number {
	const sorted = [...list].sort((x, y) => x[0] - y[0]);
	let total = 0;
	let [cs, ce] = sorted[0] ?? [0, 0];
	for (const [s, e] of sorted.slice(1)) {
		if (s <= ce) ce = Math.max(ce, e);
		else {
			total += ce - cs;
			[cs, ce] = [s, e];
		}
	}
	return total + ce - cs;
}

/** Busy minutes per day from `from` to `to` (inclusive) for these weekly classes. */
export function scheduleBusy(classes: ClassBlock[], from: string, to: string): Record<string, number> {
	const byDate: Record<string, number> = {};
	for (let d = from; d <= to; d = addDays(d, 1)) {
		const wd = parseDay(d).getDay();
		const on = classes.filter((c) => {
			if (c.day !== wd) return false;
			if (c.every_weeks === 1) return true;
			// every other week, counted from its first meeting (else from the term's first week)
			const week = Math.floor(daysBetween(c.first_date ?? from, d) / 7);
			return week % 2 === 0;
		});
		if (on.length) byDate[d] = Math.min(1440, unionMinutes(on.map((c) => [c.start, c.end])));
	}
	return byDate;
}
