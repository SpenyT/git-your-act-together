import { describe, expect, it } from 'vitest';
import { fold, matches, words } from './search.js';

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
