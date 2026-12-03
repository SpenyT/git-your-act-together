// An assistant sends the user to /oauth/consent?authorization_id=… to approve a connection. If
// they aren't signed in they go through /login first (magic link, Google, ...: every route ends
// in the (app) guard), so the consent address is remembered here and the guard sends them back.
// localStorage, not sessionStorage: a magic link opens in a new tab.

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const KEY = 'oauth_return';
/** Supabase drops an unanswered authorization request after about this long. */
const MAX_AGE_MS = 10 * 60 * 1000;
/** Only our own consent page, never an address someone else supplied. */
const CONSENT = /^\/oauth\/consent\?authorization_id=[\w-]{1,100}$/;

export function rememberConsent(path: string, store: Store = localStorage, now = Date.now()) {
	if (CONSENT.test(path)) store.setItem(KEY, JSON.stringify({ path, at: now }));
}

/** The consent address to go back to, once (null if none was waiting or it's too old). */
export function takeConsentReturn(store: Store = localStorage, now = Date.now()): string | null {
	const raw = store.getItem(KEY);
	if (!raw) return null;
	store.removeItem(KEY);
	try {
		const { path, at } = JSON.parse(raw);
		return typeof path === 'string' && CONSENT.test(path) && now - at < MAX_AGE_MS ? path : null;
	} catch {
		return null;
	}
}
