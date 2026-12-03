// gityouracttogether.com/mcp -> the `mcp` Edge Function, so the connector address is ours, not supabase.co.
// Production only: the dev site sits behind Cloudflare Access, where assistants can't reach it anyway.
// Everything (method, headers, body, the OAuth metadata path) is passed through untouched.
const UPSTREAM = 'https://bckhkaqgqetnnipyxcpr.supabase.co/functions/v1/mcp';

export function onRequest({ request }) {
	const url = new URL(request.url);
	if (!/^(www\.)?gityouracttogether\.com$/.test(url.hostname)) return new Response('Not found', { status: 404 });
	return fetch(UPSTREAM + url.pathname.slice('/mcp'.length) + url.search, { method: request.method, headers: request.headers, body: request.body, redirect: 'manual' });
}
