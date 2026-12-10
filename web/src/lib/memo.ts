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

/** Same JSON data: arrays, plain objects and primitives compared all the way down, without building strings. */
export function same(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
	if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((x, i) => same(x, (b as unknown[])[i]));
	const ka = Object.keys(a);
	return ka.length === Object.keys(b).length && ka.every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/**
 * For reloads: per key, the rows the server sent last and the value the state held after them.
 * `put(key, next, get, set)` calls `set(next)` unless the server sent the same rows again and the state still holds
 * what it got then (nothing changed here since): a reload that brought nothing new then reruns nothing. It never
 * walks the state itself (a proxy, slow to walk), only the fresh rows against the last ones.
 */
export function fromServer() {
	const seen = new Map<string, { rows: unknown; value: unknown }>();
	return <T>(key: string, next: T, get: () => unknown, set: (value: T) => void) => {
		const last = seen.get(key);
		if (last && last.value === get() && same(last.rows, next)) return;
		set(next);
		seen.set(key, { rows: next, value: get() });
	};
}
