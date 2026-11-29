// Who is calling? The gateway's verify_jwt lets the public publishable key (sb_publishable_…)
// through, so each function asks Auth for the caller's user: only a real session has one.

export const cors = {
	'Access-Control-Allow-Origin': '*',
	'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
};

export const json = (status: number, body: unknown) =>
	new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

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
