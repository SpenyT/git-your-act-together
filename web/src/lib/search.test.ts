import { describe, expect, it } from 'vitest';
import { fold, matches, rank, titlesOf, words, type Entry } from './search.js';

describe('search', () => {
	it('folds case and accents', () => {
		expect(fold('Échéance À Venir')).toBe('echeance a venir');
	});

	it('an empty or blank query matches everything', () => {
		expect(matches('', 'anything')).toBe(true);
		expect(matches('   ', 'anything')).toBe(true);
		expect(words('  ')).toEqual([]);
	});

	it('every word has to be there, in any order, as part of a word', () => {
		const hay = fold('Encryption passphrase recovery key');
		expect(matches('encrypt', hay)).toBe(true);
		expect(matches('key recov', hay)).toBe(true);
		expect(matches('encrypt calendar', hay)).toBe(false);
	});

	it('accents in the query or the text do not matter', () => {
		expect(matches('echeance', fold('Échéances'))).toBe(true);
		expect(matches('Échéance', fold('echeances'))).toBe(true);
	});
});

const entry = (group: Entry['group'], id: string, title: string, weight = 0, extra = ''): Entry => ({ group, id, title, hay: fold(`${title} ${extra}`), weight });

describe('rank', () => {
	const entries = [
		entry('items', 'a', 'Midterm 2', 1),
		entry('items', 'b', 'Study for the midterm', 1),
		entry('items', 'c', 'Lab report: midterm data', 5),
		entry('items', 'd', 'Old midterm', 0),
		entry('pages', 'p1', 'Timeline'),
		entry('pages', 'p2', 'Today'),
		entry('actions', 'n', 'New item'),
		entry('settings', 'vault', 'Encryption', 0, 'passphrase password')
	];
	const titles = titlesOf(entries);
	const ids = (q: string, group = 'items') => rank(entries, titles, q).find((g) => g.group === group)?.entries.map((e) => e.id);

	it('puts titles that start with the query first', () => {
		expect(ids('midterm')![0]).toBe('a');
	});

	it('breaks ties by weight, so open and soon-due work comes before the rest', () => {
		expect(ids('midterm')).toEqual(['a', 'c', 'b', 'd']);
	});

	it('finds things by words that are not in the title', () => {
		expect(ids('password', 'settings')).toEqual(['vault']);
	});

	it('with nothing typed it offers pages and actions only', () => {
		expect(rank(entries, titles, '').map((g) => g.group)).toEqual(['pages', 'actions']);
	});

	it('with nothing typed it keeps the order it was given, not alphabetical', () => {
		const pages = [entry('pages', 'z', 'Today'), entry('pages', 'a', 'Calendar')];
		expect(rank(pages, titlesOf(pages), '')[0].entries.map((e) => e.id)).toEqual(['z', 'a']);
	});

	it('caps each group and drops empty ones', () => {
		const many = Array.from({ length: 30 }, (_, i) => entry('items', String(i), `Reading ${i}`));
		const r = rank(many, titlesOf(many), 'reading');
		expect(r).toHaveLength(1);
		expect(r[0].entries).toHaveLength(8);
		expect(rank(entries, titles, 'zzzz')).toEqual([]);
	});

	it('stays fast on a lot of data: 5000 entries rank well inside a frame', () => {
		const lots = Array.from({ length: 5000 }, (_, i) => entry('items', String(i), `Reading ${i} chapter ${i % 17}`, i % 50));
		const t = titlesOf(lots);
		const start = performance.now();
		for (let n = 0; n < 20; n++) rank(lots, t, 'read chap');
		expect((performance.now() - start) / 20).toBeLessThan(16);
	});
});
