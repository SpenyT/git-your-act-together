import { expect, test } from 'vitest';
import { embedOf } from './media.js';

const YT = 'https://www.youtube-nocookie.com/embed/';

test('YouTube and YouTube Music links become a nocookie embed', () => {
	expect(embedOf('https://www.youtube.com/watch?v=jfKfPfyJRdk')?.src).toBe(`${YT}jfKfPfyJRdk?enablejsapi=1&rel=0`);
	expect(embedOf('https://music.youtube.com/watch?v=jfKfPfyJRdk&si=x')?.kind).toBe('youtube');
	expect(embedOf('https://youtu.be/jfKfPfyJRdk?t=1m30s', { autoplay: true })?.src).toBe(`${YT}jfKfPfyJRdk?enablejsapi=1&rel=0&start=90&autoplay=1`);
	expect(embedOf('https://music.youtube.com/playlist?list=PLabc_-1')?.src).toBe(`${YT}videoseries?enablejsapi=1&rel=0&list=PLabc_-1`);
});

test('Spotify links become an embed, locale prefix or not', () => {
	expect(embedOf('https://open.spotify.com/playlist/37i9dQZF1DX8NTLI2TtZa6?si=1')?.src).toBe('https://open.spotify.com/embed/playlist/37i9dQZF1DX8NTLI2TtZa6');
	expect(embedOf('https://open.spotify.com/intl-fr/track/4uLU6hMCjMI75M1A2tKUQC')?.src).toBe('https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC');
});

test('anything else is refused', () => {
	for (const bad of ['', 'not a link', 'javascript:alert(1)', 'https://evil.com/watch?v=jfKfPfyJRdk', 'https://youtube.com/watch?v=short', 'https://open.spotify.com/user/x'])
		expect(embedOf(bad)).toBeNull();
});
