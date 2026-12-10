/**
 * One IndexedDB store, one request per call. Anything that fails (private windows may have no IndexedDB) answers
 * `undefined`: what is kept here only saves time, so losing it is never an error.
 */
export function idbStore(name: string, store: string) {
	return function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
		return new Promise((resolve) => {
			try {
				const open = indexedDB.open(name, 1);
				open.onupgradeneeded = () => open.result.createObjectStore(store);
				open.onerror = () => resolve(undefined);
				open.onsuccess = () => {
					const db = open.result;
					const done = (v?: T) => {
						db.close();
						resolve(v);
					};
					try {
						const req = fn(db.transaction(store, mode).objectStore(store));
						req.onsuccess = () => done(req.result);
						req.onerror = () => done();
					} catch {
						done(); // a value that can't be stored
					}
				};
			} catch {
				resolve(undefined);
			}
		});
	};
}
