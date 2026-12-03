// "Let this assistant read my encrypted text": stores a copy of the user's data key for ONE
// connected assistant, sealed under MCP_KEY (see _shared/seal.ts) with the user and the assistant
// bound in, so it opens for nothing else. The browser sends the key here over TLS only after the
// user typed their passphrase on the consent page; this function never logs it.
//
// POST { client_id, key } → { ok: true }     key: the 32-byte data key, base64
//   The connection (its mcp_grants row) must already exist: the consent page makes it first.
// Disconnecting deletes the row, and the copy with it. A trigger also clears every copy when
// encryption is turned off (migration 20261210000000_mcp.sql).
import { seal } from '../_shared/seal.ts';
import { callerId, cors, json, logFail, mcpKey } from '../_shared/auth.ts';

Deno.serve(async (req) => {
	const started = performance.now();
	const fail = (status: number, error: string) => {
		logFail('mcp-grant', status, error, started); // messages never contain keys or ids
		return json(req, status, { error });
	};
	if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
	if (req.method !== 'POST') return fail(405, 'Use POST.');
	const userId = await callerId(req);
	if (!userId) return fail(401, 'Sign in first.');
	const sealKey = await mcpKey();
	if (!sealKey) return fail(500, 'Assistant access to encrypted data is not set up on the server.');

	let clientId: unknown, key: unknown;
	try {
		({ client_id: clientId, key } = await req.json());
	} catch {
		return fail(400, 'Send { "client_id": "…", "key": "…" }.');
	}
	if (typeof clientId !== 'string' || !clientId || clientId.length > 200) return fail(400, 'Send the assistant\'s client_id.');
	let raw: Uint8Array;
	try {
		raw = Uint8Array.from(atob(String(key)), (c) => c.charCodeAt(0));
	} catch {
		return fail(400, 'The key must be base64.');
	}
	if (raw.length !== 32) return fail(400, 'The key must be 32 bytes.');

	const sealed = await seal(String(key), `${userId}|${clientId}`, sealKey);
	// As the user (their own token): row-level security means it can only ever touch their own row.
	const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/mcp_grants?user_id=eq.${userId}&client_id=eq.${encodeURIComponent(clientId)}`, {
		method: 'PATCH',
		headers: { Authorization: req.headers.get('authorization') ?? '', apikey: Deno.env.get('SUPABASE_ANON_KEY') ?? '', 'Content-Type': 'application/json', Prefer: 'return=representation' },
		body: JSON.stringify({ sealed_key: sealed })
	});
	if (!res.ok) return fail(502, 'Could not save.');
	if (!(await res.json()).length) return fail(404, 'Approve the connection first.');
	return json(req, 200, { ok: true });
});
