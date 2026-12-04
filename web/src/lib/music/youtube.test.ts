import { expect, test } from 'vitest';
import { toCollections } from './youtube.js';
import { PROVIDERS } from './index.js';

test('playlists become collections with a link the player understands, liked videos first', () => {
	const out = toCollections(
		[
			{ id: 'PLabc_-1', snippet: { title: 'Focus', thumbnails: { default: { url: 'https://i.ytimg.com/a.jpg' }, medium: { url: 'https://i.ytimg.com/b.jpg' } } }, contentDetails: { itemCount: 12 } },
			{ id: 'PLnoimg', snippet: { title: '' } }
		],
		'LLxyz'
	);
	expect(out.map((c) => c.link)).toEqual([
		'https://www.youtube.com/playlist?list=LLxyz',
		'https://www.youtube.com/playlist?list=PLabc_-1',
		'https://www.youtube.com/playlist?list=PLnoimg'
	]);
	expect(out[1]).toMatchObject({ title: 'Focus', image: 'https://i.ytimg.com/b.jpg' });
	expect(out[2].title).toBe('PLnoimg'); // an unnamed list still shows something
});

test('anything that is not a plain id or an https thumbnail is dropped', () => {
	const out = toCollections([
		{ id: 'x&evil=1', snippet: { title: 'bad id' } },
		{ id: 'PLok', snippet: { title: 'ok', thumbnails: { default: { url: 'javascript:alert(1)' } } } }
	]);
	expect(out).toHaveLength(1);
	expect(out[0].image).toBeUndefined();
});

test('every provider has an id and a name, and ids are unique', () => {
	expect(new Set(PROVIDERS.map((p) => p.id)).size).toBe(PROVIDERS.length);
	for (const p of PROVIDERS) expect(p.name && p.id).toBeTruthy();
});
