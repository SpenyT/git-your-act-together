import { createClient } from '@supabase/supabase-js';
import { shareAccount } from './account-cookie.js';
import type { Database } from './database.types.js';

// Anon key is public by design; RLS (see supabase/migrations) is what protects the data.
export const supabase = createClient<Database>(
	import.meta.env.VITE_SUPABASE_URL,
	import.meta.env.VITE_SUPABASE_ANON_KEY
);

// Every way in and out (sign-in, sign-out, deleted account, another device ending the session)
// passes through here, so the docs site's "Sign in / Open dashboard" never goes stale.
supabase.auth.onAuthStateChange((_event, session) => shareAccount(session?.user.email ?? null));

/** Call an Edge Function; throws an Error with the function's own message, fit to show. */
export async function callFunction<T>(name: string, body: unknown, fallback: string): Promise<T> {
	const { data, error } = await supabase.functions.invoke<T>(name, { body: body as Record<string, unknown> });
	if (error || !data) {
		let message = fallback;
		try {
			const body = await error?.context.json(); // no `error` at all (data was just empty): nothing to read
			message = body?.error ?? message;
		} catch {
			/* not our JSON error: keep the fallback */
		}
		throw new Error(message);
	}
	return data;
}

/** A row of a public table, e.g. Row<'items'>. */
export type Row<T extends keyof Database['public']['Tables']> =
	Database['public']['Tables'][T]['Row'];

/** A ticket with a due date: the planner, calendar and timeline only ever see these. A ticket without one is board-only. */
export type Item = Row<'items'> & { due_at: string };
