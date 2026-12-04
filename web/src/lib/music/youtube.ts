import { m } from '../paraglide/messages.js';
import { googleClientId, loadGis } from '../gis.js';
import { MusicError, type Collection, type MusicProvider } from './types.js';

// YouTube (and so YouTube Music): the person's own playlists through their Google account.
// Google's token popup hands the browser a short-lived access token, kept in memory only and
// never sent to our servers; the YouTube Data API is read straight from the browser. Read-only:
// the one permission is "view your YouTube account". Playback stays in YouTube's own embed.

const SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';
const API = 'https://www.googleapis.com/youtube/v3';

type TokenResponse = { access_token?: string; expires_in?: number; scope?: string; error?: string };
type Waiting = { resolve: (t: TokenResponse) => void; reject: (e: Error) => void };
type TokenClient = { requestAccessToken(o?: { prompt?: string }): void };

let client: TokenClient | undefined;
let waiting: Waiting | undefined;
let token: { value: string; until: number } | undefined;

async function prepare() {
	if (client || !googleClientId) return;
	const accounts = await loadGis();
	client = accounts.oauth2.initTokenClient({
		client_id: googleClientId,
		scope: SCOPE,
		callback: (r: TokenResponse) =>
			r.access_token ? waiting?.resolve(r) : waiting?.reject(new MusicError(r.error === 'access_denied' ? m.music_cancelled() : m.music_not_connected())),
		error_callback: (e: { type?: string }) => waiting?.reject(new MusicError(e.type === 'popup_closed' ? m.music_cancelled() : m.music_popup()))
	});
}

/** A usable access token, asking Google again when there is none. The popup opens synchronously, so call from a click. */
function ensureToken(force = false): Promise<string> {
	if (!force && token && token.until > Date.now() + 30_000) return Promise.resolve(token.value);
	if (!client) return Promise.reject(new MusicError(m.music_loading()));
	const got = new Promise<TokenResponse>((resolve, reject) => (waiting = { resolve, reject }));
	client.requestAccessToken();
	return got.then((r) => {
		// Google lets people untick individual permissions: without this one there is nothing to read
		if (!r.scope?.split(' ').includes(SCOPE)) throw new MusicError(m.music_scope());
		token = { value: r.access_token!, until: Date.now() + (r.expires_in ?? 3600) * 1000 };
		return token.value;
	});
}

type Item = { id?: string; snippet?: { title?: string; thumbnails?: Record<string, { url?: string }> }; contentDetails?: { itemCount?: number; relatedPlaylists?: { likes?: string } } };

/** Playlists as collections, preceded by the liked-videos list when the account has one. Pure, so it can be tested. */
export function toCollections(playlists: Item[], likes?: string): Collection[] {
	const link = (id: string) => `https://www.youtube.com/playlist?list=${id}`;
	const out: Collection[] = [];
	if (likes && /^[\w-]+$/.test(likes)) out.push({ id: likes, title: m.music_liked(), link: link(likes) });
	for (const p of playlists) {
		if (!p.id || !/^[\w-]+$/.test(p.id)) continue;
		const th = p.snippet?.thumbnails;
		const image = (th?.medium ?? th?.default)?.url;
		out.push({
			id: p.id,
			title: p.snippet?.title || p.id,
			detail: p.contentDetails?.itemCount === undefined ? undefined : m.music_items({ count: p.contentDetails.itemCount }),
			image: image?.startsWith('https://') ? image : undefined,
			link: link(p.id)
		});
	}
	return out;
}

async function get(path: string, tok: string): Promise<{ items?: Item[] }> {
	const res = await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${tok}` } });
	if (res.status === 401) {
		token = undefined; // the next click asks Google again
		throw new MusicError(m.music_expired());
	}
	if (res.status === 403) throw new MusicError(m.music_api_off());
	if (!res.ok) throw new MusicError(m.music_failed());
	return res.json();
}

async function load(tok: string) {
	const [lists, me] = await Promise.all([
		get('playlists?part=snippet,contentDetails&mine=true&maxResults=50', tok),
		get('channels?part=contentDetails&mine=true', tok).catch(() => ({ items: [] }) as { items: Item[] })
	]);
	return toCollections(lists.items ?? [], me.items?.[0]?.contentDetails?.relatedPlaylists?.likes);
}

export const youtube: MusicProvider = {
	id: 'youtube',
	name: 'YouTube',
	available: !!googleClientId,
	prepare,
	async connect() {
		await ensureToken(true);
	},
	collections() {
		// ensureToken runs its synchronous part (the popup) right here, inside the click
		return ensureToken().then(load);
	},
	async disconnect() {
		const t = token?.value;
		token = undefined;
		if (!t) return;
		const accounts = await loadGis().catch(() => undefined);
		accounts?.oauth2.revoke(t, () => {});
	}
};
