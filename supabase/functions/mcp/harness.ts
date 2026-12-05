// Shared by the contract tests and the evals: a signed-up user, and the assistant tools as that
// user's assistant sees them, run in-process (no HTTP, no OAuth) against the local Supabase. The
// stand-in server only collects the tool handlers; the user's client is real, so row-level
// security is the real thing. The OAuth and gate path (index.ts) is not covered.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';
import { registerTools } from './tools.ts';

// the local stack's address and key: from the environment, else web/.env.local (as the Playwright tests do)
const env = new Map<string, string>();
try {
	for (const line of Deno.readTextFileSync(new globalThis.URL('../../../web/.env.local', import.meta.url)).split(/\r?\n/)) {
		const i = line.indexOf('=');
		if (i > 0 && !line.startsWith('#')) env.set(line.slice(0, i).trim(), line.slice(i + 1).trim());
	}
} catch { /* no file: the environment has them */ }
const get = (k: string) => Deno.env.get(k) ?? env.get(k);
const URL = get('SUPABASE_URL') ?? get('VITE_SUPABASE_URL') ?? 'http://127.0.0.1:54321';
const ANON = get('SUPABASE_ANON_KEY') ?? get('VITE_SUPABASE_ANON_KEY') ?? '';

/** The local stack's admin client, for a test to set up what no user may (such as a second member). Never in the server. */
export const admin = () => createClient(URL, get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false, autoRefreshToken: false } });

export type Handler = (args: Record<string, unknown>) => Promise<{ isError?: boolean; content: { text: string }[] }>;

/** A signed-up user and the tools as that user's assistant sees them. `key`: the shared data key of an encrypted account. */
export async function connect(opts: { encrypted?: boolean; share?: boolean } = {}) {
	const db: SupabaseClient = createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
	const { data, error } = await db.auth.signUp({ email: `mcp-${crypto.randomUUID().slice(0, 8)}@example.com`, password: crypto.randomUUID() });
	if (error || !data.user) throw new Error(`sign-up failed: ${error?.message}`);
	const userId = data.user.id;
	let key: CryptoKey | null = null;
	if (opts.encrypted) {
		// the wrapped values are placeholders: the function only checks that a passphrase wrap exists
		const v = await db.from('vault').insert({ user_id: userId, kdf: 'argon2id', kdf_params: {}, kdf_salt: 'x', wrapped_by_passphrase: 'x', wrapped_by_recovery: 'x' });
		if (v.error) throw new Error(`vault failed: ${v.error.message}`);
		if (opts.share) key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
	}
	/** The tools as one request sees them: the real server is stateless and builds them anew for every request, so each call does too (no cache carries over). */
	const register = () => {
		const handlers = new Map<string, Handler>();
		const listed: { name: string; description: string; shape: z.ZodRawShape }[] = [];
		// like the SDK, check the arguments against the tool's schema (which also fills in defaults) before running it
		const stand = {
			registerTool: (name: string, meta: { description: string; inputSchema: z.ZodRawShape }, fn: Handler) => {
				listed.push({ name, description: meta.description, shape: meta.inputSchema });
				handlers.set(name, (args) => {
					const parsed = z.object(meta.inputSchema).safeParse(args);
					return parsed.success ? fn(parsed.data) : Promise.resolve({ isError: true, content: [{ text: parsed.error.message }] });
				});
			}
		};
		registerTools(stand as never, { db, userId, tz: 'UTC', via: 'Contract test', key });
		return { handlers, listed };
	};
	/** Calls a tool; returns what it sent back, parsed, and whether it was an error. */
	const call = async (name: string, args: Record<string, unknown> = {}) => {
		const r = await register().handlers.get(name)!(args);
		const text = r.content[0].text;
		return r.isError ? { error: true as const, text, data: null } : { error: false as const, text, data: JSON.parse(text) };
	};
	const { handlers, listed } = register();
	/** The tools as an assistant is shown them: name, description and argument shape. */
	const tools = listed;
	return { db, userId, call, handlers, tools };
}

