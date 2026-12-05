import { m } from './paraglide/messages.js';
// iCalendar (.ics, RFC 5545) export of study sessions and deadlines. Pure; the page triggers the download.

export interface IcsSession {
	itemId: string;
	/** Local day, "YYYY-MM-DD": an all-day event, since the planner assigns days, not times. */
	date: string;
	title: string;
	minutes: number;
	project: string;
}
export interface IcsDeadline {
	itemId: string;
	/** ISO timestamp. */
	at: string;
	title: string;
	kind: string;
	project: string;
}

const DOMAIN = 'git-your-act-together';

/** Escape TEXT values: backslash, semicolon, comma, newline. */
export function escapeText(s: string): string {
	return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Fold a content line to 75 octets per line (continuations start with a space), never splitting a character. */
export function fold(line: string): string {
	const enc = new TextEncoder();
	const out: string[] = [];
	let cur = '';
	let bytes = 0;
	for (const ch of line) {
		const n = enc.encode(ch).length;
		const limit = out.length ? 74 : 75; // continuation lines spend one octet on the leading space
		if (bytes + n > limit) {
			out.push(cur);
			cur = '';
			bytes = 0;
		}
		cur += ch;
		bytes += n;
	}
	out.push(cur);
	return out.join('\r\n ');
}

const utc = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const dateOnly = (day: string) => day.replace(/-/g, '');
const nextDay = (day: string) => {
	const [y, m, d] = day.split('-').map(Number);
	const n = new Date(Date.UTC(y, m - 1, d + 1));
	return n.toISOString().slice(0, 10).replace(/-/g, '');
};
const hm = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`);

/** Stable UIDs, so calendar apps that support it update events on re-import instead of duplicating. */
export function toIcs(sessions: IcsSession[], deadlines: IcsDeadline[], now = new Date()): string {
	const stamp = utc(now);
	const lines = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		`PRODID:-//${DOMAIN}//study plan//EN`,
		'CALSCALE:GREGORIAN',
		'METHOD:PUBLISH',
		`X-WR-CALNAME:${escapeText(m.ics_calname())}`
	];
	for (const s of sessions) {
		lines.push(
			'BEGIN:VEVENT',
			`UID:${s.itemId}-${s.date}@${DOMAIN}`,
			`DTSTAMP:${stamp}`,
			`DTSTART;VALUE=DATE:${dateOnly(s.date)}`,
			`DTEND;VALUE=DATE:${nextDay(s.date)}`,
			`SUMMARY:${escapeText(m.ics_session({ title: s.title, time: hm(s.minutes) }))}`,
			`DESCRIPTION:${escapeText(m.ics_session_desc({ project: s.project, time: hm(s.minutes), title: s.title }))}`,
			'TRANSP:TRANSPARENT',
			'END:VEVENT'
		);
	}
	for (const d of deadlines) {
		const at = new Date(d.at);
		lines.push(
			'BEGIN:VEVENT',
			`UID:${d.itemId}-due@${DOMAIN}`,
			`DTSTAMP:${stamp}`,
			`DTSTART:${utc(at)}`,
			'DURATION:PT30M',
			`SUMMARY:${escapeText((d.kind === 'exam' ? m.ics_exam : m.ics_due)({ title: d.title, project: d.project }))}`,
			'END:VEVENT'
		);
	}
	lines.push('END:VCALENDAR');
	return lines.map(fold).join('\r\n') + '\r\n';
}
