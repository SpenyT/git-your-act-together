import { expect, test } from 'vitest';
import { checkCalendarUrl, isPrivateIp } from '../../../supabase/functions/fetch-ics/validate.js';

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

test('web page links copied by mistake get a hint pointing at the right address', () => {
	const reason = (u: string) => {
		const r = checkCalendarUrl(u);
		return r.ok ? '' : r.reason;
	};
	expect(reason('https://calendar.google.com/calendar/u/0?cid=YWJjQGdtYWlsLmNvbQ')).toMatch(/Connect Google Calendar/);
	expect(reason('https://calendar.google.com/calendar/embed?src=abc%40gmail.com')).toMatch(/iCal format/);
	expect(reason('https://outlook.live.com/owa/calendar/00000000/abc/calendar.html')).toMatch(/ICS link/);
	expect(reason('https://www.icloud.com/calendar/')).toMatch(/webcal/);
	expect(reason('https://outlook.live.com/owa/calendar/00000000/abc/calendar.ics')).toBe('');
});

test('what a hostname resolves to is checked too: private, local and reserved IPs are refused', () => {
	for (const ip of ['10.1.2.3', '127.0.0.1', '169.254.169.254', '172.31.0.1', '192.168.0.1', '100.64.0.1', '0.0.0.0', '::1', 'fc00::1', 'FE80::1', 'ff02::1', '::ffff:10.0.0.1', '64:ff9b::a00:1'])
		expect(isPrivateIp(ip), ip).toBe(true);
	for (const ip of ['142.250.80.46', '17.253.144.10', '2607:f8b0:4004:c1b::64'])
		expect(isPrivateIp(ip), ip).toBe(false);
});
