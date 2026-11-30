// The commit bar's parser. Reads a line like a git command line: words split on spaces,
// "double quotes" (straight or curly) keep a phrase together and always go to the title.
//   "Client report" 6h fri 19 MATH221 exam
// Unquoted words are a duration (6h, 1.5h, 2h30, 45m), a date (fri, fri 19, 19 dec, dec 19,
// tomorrow), a course code, or a kind; anything else is part of the title.
import { getLocale } from './paraglide/runtime.js';
import { addDays, parseDay } from './date.js';
import { kindLabel } from './labels.js';
import type { Kind } from './engine/index.js';

export type Parsed = { title: string; minutes?: number; due?: string; courseId?: string; kind?: Kind };

const KINDS: Kind[] = ['exam', 'assignment', 'reading', 'project']; // not "other": too common a word
const RELATIVE: Record<string, number> = { today: 0, tomorrow: 1, tmrw: 1, demain: 1 };
const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\.$/, '');

/** Splits on spaces; "quoted" or “quoted” text stays one phrase. */
export function tokenize(text: string): { word: string; quoted: boolean }[] {
	return [...text.matchAll(/["“”]([^"“”]*)["“”]?|(\S+)/g)]
		.map(([, q, w]) => (q !== undefined ? { word: q.trim(), quoted: true } : { word: w, quoted: false }))
		.filter((t) => t.word);
}

function duration(w: string): number | undefined {
	const h = /^(\d+(?:[.,]\d+)?)h(?:(\d{1,2})m?)?$/.exec(w);
	if (h) return Math.round(parseFloat(h[1].replace(',', '.')) * 60) + (Number(h[2]) || 0);
	const m = /^(\d+)m(?:in)?$/.exec(w);
	return m ? Number(m[1]) : undefined;
}

/** Weekday or month a word starts (3+ letters), in the app's language first, then English. */
function name(w: string, locales: string[]): { weekday?: number; month?: number } | undefined {
	if (w.length < 3 || !/^\p{L}+$/u.test(w)) return;
	for (const l of locales) {
		for (let wd = 0; wd < 7; wd++) if (norm(parseDay(addDays('2026-11-29', wd)).toLocaleDateString(l, { weekday: 'long' })).startsWith(w)) return { weekday: wd };
		for (let mo = 0; mo < 12; mo++) if (norm(new Date(2026, mo, 1).toLocaleDateString(l, { month: 'long' })).startsWith(w)) return { month: mo };
	}
}

/** The next date on or after today that fits every given part ("fri" alone means the next Friday). */
function resolve(today: string, p: { weekday?: number; month?: number; day?: number }): string | undefined {
	const start = p.day === undefined && p.month === undefined ? 1 : 0;
	for (let i = start; i < 400; i++) {
		const s = addDays(today, i);
		const d = parseDay(s);
		if ((p.weekday ?? d.getDay()) === d.getDay() && (p.day ?? d.getDate()) === d.getDate() && (p.month ?? d.getMonth()) === d.getMonth()) return s;
	}
}

export function parseCommit(
	text: string,
	today: string,
	courses: { id: string; code: string }[],
	locales: string[] = [getLocale(), 'en']
): Parsed {
	const tokens = tokenize(text);
	const words = tokens.map((t) => (t.quoted ? '' : norm(t.word)));
	const names = words.map((w) => name(w, locales));
	const code = (s: string) => s.replace(/\s+/g, '').toLowerCase();
	const title: string[] = [];
	const out: Parsed = { title: '' };
	const date: { weekday?: number; month?: number; day?: number } = {};
	let dated = false;
	let minutes = 0;

	for (let i = 0; i < tokens.length; i++) {
		const { word, quoted } = tokens[i];
		const w = words[i];
		if (quoted) {
			title.push(word);
			continue;
		}
		// course codes may contain a space: "MATH 221"
		const course =
			(i + 1 < tokens.length && !tokens[i + 1].quoted && courses.find((c) => code(c.code) === code(word + tokens[i + 1].word))) ||
			courses.find((c) => code(c.code) === code(word));
		if (course) {
			out.courseId = course.id;
			if (code(course.code) !== code(word)) i++;
			continue;
		}
		const dur = duration(w);
		if (dur) {
			minutes += dur;
			continue;
		}
		if (w in RELATIVE) {
			out.due = addDays(today, RELATIVE[w]);
			continue;
		}
		if (names[i]) {
			Object.assign(date, names[i]);
			dated = true;
			continue;
		}
		// a bare number is a day only next to a date word: "fri 19", "dec 19", "19 dec" (so "Midterm 2" stays a title)
		const n = /^(\d{1,2})(?:st|nd|rd|th|er|e)?$/.exec(w);
		if (n && +n[1] >= 1 && +n[1] <= 31 && (names[i - 1] || names[i + 1]?.month !== undefined)) {
			date.day = +n[1];
			dated = true;
			continue;
		}
		const kind = KINDS.find((k) => w === k || w === norm(kindLabel(k)));
		if (kind) {
			out.kind = kind;
			continue;
		}
		title.push(word);
	}
	out.title = title.join(' ');
	if (minutes) out.minutes = minutes;
	if (dated) out.due = resolve(today, date) ?? out.due;
	return out;
}
