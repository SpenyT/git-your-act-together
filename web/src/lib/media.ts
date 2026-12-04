/**
 * A pasted Spotify, YouTube or YouTube Music link, as the player to embed (null for anything else).
 * There is no account to connect: the official embeds play what the link points to. Spotify plays
 * 30 s previews unless the browser is signed in to Spotify, and it can't be started from here, so
 * only YouTube can be a ringer or follow the timer (see `ytCommand`).
 */
export type Embed = { kind: 'youtube' | 'spotify'; src: string };

const YT_ID = /^[\w-]{11}$/;
const LIST = /^[\w-]+$/;

export function embedOf(link: string, { autoplay = false } = {}): Embed | null {
	let u: URL;
	try {
		u = new URL(link.trim());
	} catch {
		return null;
	}
	if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
	const host = u.hostname.replace(/^(www|m|music)\./, '');

	if (host === 'open.spotify.com') {
		const s = u.pathname.match(/^\/(?:intl-[\w-]+\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]+)/);
		return s ? { kind: 'spotify', src: `https://open.spotify.com/embed/${s[1]}/${s[2]}` } : null;
	}

	let id: string;
	if (host === 'youtu.be') id = u.pathname.slice(1);
	else if (host === 'youtube.com')
		id = u.pathname === '/watch' ? (u.searchParams.get('v') ?? '') : (u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})/)?.[1] ?? '');
	else return null;
	const list = u.searchParams.get('list') ?? '';
	const video = YT_ID.test(id);
	if (!video && !LIST.test(list)) return null;

	const q = new URLSearchParams({ enablejsapi: '1', rel: '0' });
	if (LIST.test(list)) q.set('list', list);
	const start = seconds(u.searchParams.get('t') ?? u.searchParams.get('start') ?? '');
	if (start) q.set('start', String(start));
	if (autoplay) q.set('autoplay', '1');
	return { kind: 'youtube', src: `https://www.youtube-nocookie.com/embed/${video ? id : 'videoseries'}?${q}` };
}

/** "90", "90s", "1m30s", "1h2m" → seconds; 0 if it isn't one of those. */
function seconds(t: string): number {
	const p = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
	return p ? +(p[1] ?? 0) * 3600 + +(p[2] ?? 0) * 60 + +(p[3] ?? 0) : 0;
}

/** Play or pause a YouTube embed (made with enablejsapi=1) without loading YouTube's script. */
export function ytCommand(frame: HTMLIFrameElement | undefined, func: 'playVideo' | 'pauseVideo') {
	frame?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args: [] }), 'https://www.youtube-nocookie.com');
}
