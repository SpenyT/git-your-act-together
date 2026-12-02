/** Lowercase with accents removed, so "echeance" finds "Échéance". */
export const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** The words of a query, folded; none when it is blank. */
export const words = (query: string) => fold(query).split(/\s+/).filter(Boolean);

/**
 * Does the folded `haystack` contain every word of the query? An empty query matches everything.
 * `haystack` must already be folded (build it once, not on every keystroke).
 */
export function matches(query: string, haystack: string): boolean {
	return words(query).every((w) => haystack.includes(w));
}
