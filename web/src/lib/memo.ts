/**
 * Runs `make` only when `key` differs from the last call's (each part compared with ===) and returns the same
 * result otherwise. Inside a `$derived`, the same object means nothing that reads it runs again.
 */
export function memo<I, T>(make: (input: I) => T) {
	let last: unknown[] | undefined;
	let value: T;
	return (key: unknown[], input: I): T => {
		if (last && key.length === last.length && key.every((k, i) => k === last![i])) return value;
		last = key;
		return (value = make(input));
	};
}
