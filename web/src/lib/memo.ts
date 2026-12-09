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


/**
 * For reloads: per key, the rows the server sent last (as JSON) and the value the state held after them.
 * `put(key, next, get, set)` calls `set(next)` unless the server sent the same rows again and the state still holds
 * what it got then (nothing changed here since): a reload that brought nothing new then reruns nothing. It never
 * serializes the state itself (a proxy, slow to walk), only the fresh rows.
 */
export function fromServer() {
	const seen = new Map<string, { json: string; value: unknown }>();
	return <T>(key: string, next: T, get: () => unknown, set: (value: T) => void) => {
		const json = JSON.stringify(next);
		const last = seen.get(key);
		if (last && last.json === json && last.value === get()) return;
		set(next);
		seen.set(key, { json, value: get() });
	};
}
