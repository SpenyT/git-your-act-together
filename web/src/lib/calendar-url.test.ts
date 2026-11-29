import { expect, test } from 'vitest';
import { checkCalendarUrl } from '../../../supabase/functions/fetch-ics/validate.js';

const ok = (u: string) => {
	const r = checkCalendarUrl(u);
	return r.ok ? r.url.toString() : null;
};

test('public https calendar addresses are allowed; webcal becomes https', () => {
	expect(ok('https://calendar.google.com/calendar/ical/abc%40group.calendar.google.com/private-x/basic.ics')).toMatch(/^https:/);
	expect(ok('webcal://p01-caldav.icloud.com/published/2/abc')).toBe('https://p01-caldav.icloud.com/published/2/abc');
	expect(ok('  https://outlook.office365.com/owa/calendar/x/reachcalendar.ics  ')).toMatch(/^https:/);
});

test('anything that could reach a private network, or is not https, is refused', () => {
	for (const bad of [
		'http://calendar.google.com/x.ics',
		'ftp://example.com/x.ics',
		'https://localhost/x.ics',
		'https://127.0.0.1/x.ics',
		'https://10.0.0.5/x.ics',
		'https://172.20.1.1/x.ics',
		'https://192.168.1.10/x.ics',
		'https://169.254.169.254/latest/meta-data',
		'https://[::1]/x.ics',
		'https://[fd00::1]/x.ics',
		'https://intranet/x.ics',
		'https://printer.local/x.ics',
		'https://user:pass@example.com/x.ics',
		'https://example.com:8443/x.ics',
		'not a url'
	])
		expect(ok(bad), bad).toBeNull();
});
