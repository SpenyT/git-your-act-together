import { expect, test } from 'vitest';
import { problemText } from './validity.js';
import { m } from './paraglide/messages.js';

const input = (type: string, validity: object, extra: object = {}) => ({ type, min: '', max: '', step: '', validity, ...extra });

test('each way a field can be wrong has its own words', () => {
	expect(problemText(input('text', { valueMissing: true }))).toBe(m.invalid_missing());
	expect(problemText(input('url', { typeMismatch: true }))).toBe(m.invalid_url());
	expect(problemText(input('email', { typeMismatch: true }))).toBe(m.invalid_email());
	expect(problemText(input('number', { rangeUnderflow: true }, { min: '0.5' }))).toBe(m.invalid_min({ min: '0.5' }));
	expect(problemText(input('number', { rangeOverflow: true }, { max: '200' }))).toBe(m.invalid_max({ max: '200' }));
	expect(problemText(input('number', { stepMismatch: true }, { step: '0.25' }))).toBe(m.invalid_step({ step: '0.25' }));
	expect(problemText(input('text', { badInput: true }))).toBe(m.invalid_bad());
});

test('a date range names the day in words', () => {
	expect(problemText(input('date', { rangeUnderflow: true }, { min: '2026-12-05' }))).toBe(m.invalid_date_min({ min: 'Dec 5, 2026' }));
	expect(problemText(input('date', { rangeOverflow: true }, { max: '2026-12-05' }))).toBe(m.invalid_date_max({ max: 'Dec 5, 2026' }));
});
