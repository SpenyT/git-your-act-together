// A signed-out visit to an app page (a "Try it" link in the docs, a bookmark) goes through /login
// first; the page is remembered here and the (app) guard sends them back once they are signed in.
// localStorage, not sessionStorage: a magic link opens in a new tab. Only our own pages are kept,
// never an address someone else supplied.

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const KEY = 'app_return';
/** Long enough to open the mail and click the magic link. */
const MAX_AGE_MS = 30 * 60 * 1000;
/** One of the (app) pages, optionally with a sub-path and a query: no scheme, no host, no control characters. */
const PAGE = /^\/(?:board|calendar|import|settings|study|timeline)(?:\/[\w-]+)*(?:\?[\w=&%.-]*)?$/;

export function rememberApp(path: string, store: Store = localStorage, now = Date.now()) {
	if (PAGE.test(path)) store.setItem(KEY, JSON.stringify({ path, at: now }));
}

/** The page to go back to, once (null if none was waiting or it's too old). */
export function takeAppReturn(store: Store = localStorage, now = Date.now()): string | null {
	const raw = store.getItem(KEY);
	if (!raw) return null;
	store.removeItem(KEY);
	try {
		const { path, at } = JSON.parse(raw);
		return typeof path === 'string' && PAGE.test(path) && now - at < MAX_AGE_MS ? path : null;
	} catch {
		return null;
	}
}
