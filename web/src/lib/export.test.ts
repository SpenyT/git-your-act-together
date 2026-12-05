import { expect, test } from 'vitest';
import { buildExport, cleanRow, TABLES } from './export-doc.js';

const empty = Object.fromEntries(TABLES.map((t) => [t, []])) as unknown as Parameters<typeof buildExport>[2];

test('rows lose the account id, and calendars lose their secret addresses', () => {
	expect(cleanRow('items', { id: 'a', user_id: 'u', title: 'Quiz' })).toEqual({ id: 'a', title: 'Quiz' });
	const cal = cleanRow('calendars', { id: 'c', user_id: 'u', name: 'Work', url: 'https://secret', url_sealed: 'e1.x', enabled: true });
	expect(cal).toEqual({ id: 'c', name: 'Work', enabled: true });
});

test('the document carries every table, the account and a plain-text warning', () => {
	const doc = buildExport('a@b.ca', { user_id: 'u', sound: 'bell' }, { ...empty, projects: [{ id: 'c', user_id: 'u', code: 'MATH 201' }] }, new Date('2026-12-01T12:00:00Z'));
	expect(Object.keys(doc.data)).toEqual([...TABLES]);
	expect(doc.data.projects).toEqual([{ id: 'c', code: 'MATH 201' }]);
	expect(doc.study).toEqual({ sound: 'bell' });
	expect(doc.account.email).toBe('a@b.ca');
	expect(doc.exported_at).toBe('2026-12-01T12:00:00.000Z');
	expect(doc.note).toMatch(/readable by anyone/);
	expect(JSON.stringify(doc)).not.toContain('"user_id"');
});
