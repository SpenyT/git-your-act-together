// Contract test for the assistant tools: call each tool the way the MCP server does, then read the
// database back and check that what the tool said is what was stored. The tools run in-process
// (no HTTP, no OAuth): registerTools gets a stand-in server that only collects the handlers, and a
// real signed-up user's Supabase client, so row-level security is the real thing. The OAuth and
// gate path (index.ts) is not covered here.
// Run: `npm run test:mcp` in web/ (needs local Supabase, `npm run vendor:mcp`, and Deno).
import { assert, assertEquals, assertMatch, assertNotEquals } from 'jsr:@std/assert@1';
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

type Handler = (args: Record<string, unknown>) => Promise<{ isError?: boolean; content: { text: string }[] }>;

/** A signed-up user and the tools as that user's assistant sees them. `key`: the shared data key of an encrypted account. */
async function connect(opts: { encrypted?: boolean; share?: boolean } = {}) {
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
		// like the SDK, check the arguments against the tool's schema (which also fills in defaults) before running it
		const stand = {
			registerTool: (name: string, meta: { inputSchema: z.ZodRawShape }, fn: Handler) =>
				void handlers.set(name, (args) => {
					const parsed = z.object(meta.inputSchema).safeParse(args);
					return parsed.success ? fn(parsed.data) : Promise.resolve({ isError: true, content: [{ text: parsed.error.message }] });
				})
		};
		registerTools(stand as never, { db, userId, tz: 'UTC', via: 'Contract test', key });
		return handlers;
	};
	/** Calls a tool; returns what it sent back, parsed, and whether it was an error. */
	const call = async (name: string, args: Record<string, unknown> = {}) => {
		const r = await register().get(name)!(args);
		const text = r.content[0].text;
		return r.isError ? { error: true as const, text, data: null } : { error: false as const, text, data: JSON.parse(text) };
	};
	const handlers = register();
	return { db, userId, call, handlers };
}

const due = (days: number) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);

Deno.test('every tool is registered, and the contract below covers the write tools', async () => {
	const { handlers } = await connect();
	assertEquals(handlers.size, 13);
});

Deno.test('add_items: what it reports is what is stored, and a retry adds nothing', async () => {
	const { db, call } = await connect();
	const args = { items: [{ course: 'SOEN 384', course_name: 'Management', title: 'Essay', kind: 'assignment', due: due(5), estimate_minutes: 120, difficulty: 3 }] };
	const r = await call('add_items', args);
	assert(!r.error, r.text);
	assertEquals(r.data.created_courses, ['SOEN 384']);
	const items = await db.from('items').select('id, title, est_minutes, difficulty, kind, course_id');
	assertEquals(items.data?.length, 1);
	assertEquals(items.data![0].id, r.data.added[0].id);
	assertEquals([items.data![0].title, items.data![0].est_minutes, items.data![0].kind], ['Essay', 120, 'assignment']);
	const courses = await db.from('courses').select('id, code');
	assertEquals(courses.data?.map((c) => c.code), ['SOEN 384']);
	assertEquals(courses.data![0].id, items.data![0].course_id);
	// it leaves a line in the user's change log, marked as coming from the assistant
	const log = await db.from('commits').select('message');
	assertMatch(log.data![0].message, /add: Essay \(via Contract test\)/);
	// retrying the same call is safe
	const again = await call('add_items', args);
	assertEquals(again.data.already_existed, ['Essay']);
	assertEquals((await db.from('items').select('id')).data?.length, 1);
});

Deno.test('update_item and log_work: changes land in the rows and the replies agree', async () => {
	const { db, call } = await connect();
	const added = await call('add_items', { items: [{ course: 'MATH 1', title: 'Sheet', due: due(4), estimate_minutes: 100 }] });
	const id = added.data.added[0].id;
	const logged = await call('log_work', { item_id: id, minutes: 40 });
	assert(!logged.error, logged.text);
	assertEquals(logged.data.remaining_minutes, 60);
	const logs = await db.from('logs').select('minutes, item_id');
	assertEquals([logs.data![0].minutes, logs.data![0].item_id], [40, id]);
	const done = await call('update_item', { item_id: id, done: true, title: 'Sheet 1' });
	assert(!done.error, done.text);
	const row = await db.from('items').select('title, status, done_at').eq('id', id).single();
	assertEquals([row.data!.title, row.data!.status], ['Sheet 1', 'done']);
	assert(row.data!.done_at);
	// reopening clears it again
	await call('update_item', { item_id: id, done: false });
	const reopened = await db.from('items').select('status, done_at').eq('id', id).single();
	assertEquals(reopened.data!.done_at, null);
	assertNotEquals(reopened.data!.status, 'done');
});

Deno.test('update_course: archived is stored, and only the given fields change', async () => {
	const { db, call } = await connect();
	await call('add_items', { items: [{ course: 'ART 2', course_name: 'Painting', title: 'Study', due: due(3), estimate_minutes: 30 }] });
	const course = (await db.from('courses').select('id, code, name, archived').single()).data!;
	assertEquals(course.archived, false);
	const r = await call('update_course', { course_id: course.id, archived: true });
	assert(!r.error, r.text);
	assertEquals(r.data.course.archived, true);
	const after = (await db.from('courses').select('code, name, archived').eq('id', course.id).single()).data!;
	assertEquals([after.code, after.name, after.archived], ['ART 2', 'Painting', true]); // what it said is what is stored; code and name untouched
	// the archived course and its items are still listed: archiving only hides it from the app's import suggestions
	const listed = await call('list_items');
	assertEquals(listed.data.courses[0].archived, true);
	assertEquals(listed.data.items.length, 1);
});

Deno.test('availability, day overrides and the study timer are stored as asked', async () => {
	const { db, call } = await connect();
	assert(!(await call('set_availability', { hours: [{ weekday: 'mon', minutes: 90 }, { weekday: 'sun', minutes: 0 }] })).error);
	const av = (await db.from('availability').select('weekday, minutes').order('weekday')).data!;
	assertEquals(av.find((a) => a.weekday === 1)?.minutes, 90); // 0 is Sunday
	assertEquals(av.find((a) => a.weekday === 0)?.minutes, 0);
	const day = due(2);
	await call('set_day_override', { date: day, minutes: 15 });
	assertEquals((await db.from('day_overrides').select('minutes').eq('date', day).single()).data?.minutes, 15);
	await call('set_day_override', { date: day, minutes: null });
	assertEquals((await db.from('day_overrides').select('minutes').eq('date', day)).data?.length, 0);
	const t = await call('set_study_method', { focus_min: 50, sound: 'bell' });
	assertEquals((await db.from('study').select('focus_min, sound').single()).data, { focus_min: 50, sound: 'bell' });
	assertEquals(t.data.study_timer.focus_min, 50);
	// the read tools see the same
	const s = await call('get_settings');
	assert(!s.error, s.text);
});

Deno.test('read tools answer for a user with data', async () => {
	const { call } = await connect();
	await call('add_items', { items: [{ course: 'X 1', title: 'Soon', due: due(1), estimate_minutes: 60 }] });
	for (const name of ['get_today', 'get_plan', 'list_items', 'get_settings']) {
		const r = await call(name);
		assert(!r.error, `${name}: ${r.text}`);
	}
});

Deno.test('bad input comes back as a readable tool error and changes nothing', async () => {
	const { db, call } = await connect();
	const typo = await call('add_items', { items: [{ course: 'X 1', title: 'Y', due: '2099-01-01', estimate_minutes: 10 }] });
	assert(typo.error);
	assertMatch(typo.text, /typo|not a real date/);
	const missing = await call('log_work', { item_id: crypto.randomUUID(), minutes: 5 });
	assert(missing.error);
	assertMatch(missing.text, /no such item/);
	const nothing = await call('update_course', { course_id: crypto.randomUUID() });
	assert(nothing.error);
	assertMatch(nothing.text, /Nothing to change/);
	assertEquals((await db.from('items').select('id')).data?.length, 0);
});

Deno.test('another user sees none of it (row-level security)', async () => {
	const a = await connect();
	const b = await connect();
	const added = await a.call('add_items', { items: [{ course: 'P 1', title: 'Private', due: due(2), estimate_minutes: 30 }] });
	const id = added.data.added[0].id;
	assertEquals((await b.call('list_items')).data.items.length, 0);
	const sneaky = await b.call('update_item', { item_id: id, title: 'Hacked' });
	assert(sneaky.error);
	assertEquals((await a.db.from('items').select('title').eq('id', id).single()).data?.title, 'Private');
});

Deno.test('encrypted account: without the shared key the tools refuse and write nothing', async () => {
	const { db, call } = await connect({ encrypted: true });
	const r = await call('add_items', { items: [{ course: 'E 1', title: 'Secret', due: due(2), estimate_minutes: 30 }] });
	assert(r.error);
	assertMatch(r.text, /end-to-end encryption/);
	assertEquals((await db.from('items').select('id')).data?.length, 0);
	assertEquals((await db.from('courses').select('id')).data?.length, 0);
});

Deno.test('encrypted account with the key shared: text is sealed in the database and readable through the tools', async () => {
	const { db, call } = await connect({ encrypted: true, share: true });
	const r = await call('add_items', { items: [{ course: 'E 2', course_name: 'Hidden name', title: 'Secret essay', due: due(3), estimate_minutes: 45 }] });
	assert(!r.error, r.text);
	const raw = JSON.stringify((await db.from('items').select('*')).data) + JSON.stringify((await db.from('courses').select('*')).data);
	assert(!raw.includes('Secret essay') && !raw.includes('Hidden name') && !raw.includes('E 2'), 'text is stored sealed');
	const listed = await call('list_items');
	assertEquals(listed.data.items[0].title, 'Secret essay');
	assertEquals(listed.data.courses[0].name, 'Hidden name');
	// archiving still stores the flag (not sealed) and the reply opens the sealed fields
	const c = await call('update_course', { course_id: listed.data.courses[0].id, archived: true, name: 'Renamed' });
	assert(!c.error, c.text);
	assertEquals(c.data.course.name, 'Renamed');
	assertEquals((await db.from('courses').select('archived').single()).data?.archived, true);
});
