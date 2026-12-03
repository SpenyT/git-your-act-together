// Who is calling? The gateway's verify_jwt lets the public publishable key (sb_publishable_…)
// through, so each function asks Auth for the caller's user: only a real session has one.
import { importKey } from './seal.ts';

let key: Promise<CryptoKey> | undefined;
/** The key calendar secrets are sealed with (the CALENDAR_KEY secret), or null if it isn't set up. */
export async function calendarKey(): Promise<CryptoKey | null> {
	try {
		return await (key ??= importKey(Deno.env.get('CALENDAR_KEY') ?? ''));
	} catch {
		key = undefined;
		return null;
	}
}

let mcpSealKey: Promise<CryptoKey> | undefined;
/** The key an assistant's copy of a user's data key is sealed with (the MCP_KEY secret), or null if it isn't set up. */
export async function mcpKey(): Promise<CryptoKey | null> {
	try {
		return await (mcpSealKey ??= importKey(Deno.env.get('MCP_KEY') ?? ''));
	} catch {
		mcpSealKey = undefined;
		return null;
	}
}

// Only the app itself may call the functions from a browser: production, its Pages previews,
// and local development.
const ALLOWED_ORIGIN = /^(https:\/\/(www\.)?gityouracttogether\.com|https:\/\/[a-z0-9-]+\.gityouracttogether\.pages\.dev|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/;

export function cors(req: Request): Record<string, string> {
	const origin = req.headers.get('origin') ?? '';
	return {
		...(ALLOWED_ORIGIN.test(origin) ? { 'Access-Control-Allow-Origin': origin } : {}),
		'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
		Vary: 'Origin'
	};
}

export const json = (req: Request, status: number, body: unknown) =>
	new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json' } });

/**
 * One anonymous line in the function's logs for a failed request: which function, the status,
 * a fixed reason and how long it took. Never a user id, IP, email, URL or calendar content.
 */
export function logFail(fn: string, status: number, reason: string, started: number) {
	console.error(JSON.stringify({ fn, status, reason, ms: Math.round(performance.now() - started) }));
}

/** The signed-in user's id, or null for anyone else. */
export async function callerId(req: Request): Promise<string | null> {
	const auth = req.headers.get('authorization');
	if (!auth?.startsWith('Bearer ')) return null;
	const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, {
		headers: { Authorization: auth, apikey: Deno.env.get('SUPABASE_ANON_KEY') ?? '' }
	});
	if (!res.ok) return null;
	const user = (await res.json()) as { id?: string };
	return user.id ?? null;
}
