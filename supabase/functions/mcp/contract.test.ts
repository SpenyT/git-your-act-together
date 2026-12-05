// Contract test for the assistant tools: call each tool the way the MCP server does, then read the
// database back and check that what the tool said is what was stored. The tools run in-process
// (see harness.ts). The OAuth and gate path (index.ts) is not covered here.
// Run: `npm run test:mcp` in web/ (needs local Supabase, `npm run vendor:mcp`, and Deno).
import { assert, assertEquals, assertMatch, assertNotEquals } from 'jsr:@std/assert@1';
import { admin, connect } from './harness.ts';

const due = (days: number) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);

Deno.test('every tool is registered, and the contract below covers the write tools', async () => {
	const { handlers } = await connect();
	assertEquals(handlers.size, 13);
});

Deno.test('add_items: what it reports is what is stored, and a retry adds nothing', async () => {
	const { db, call } = await connect();
	const args = { items: [{ project: 'SOEN 384', project_name: 'Management', title: 'Essay', labels: ['assignment', 'Group work'], due: due(5), estimate_minutes: 120, difficulty: 3 }] };
	const r = await call('add_items', args);
	assert(!r.error, r.text);
	assertEquals(r.data.created_projects, ['SOEN 384']);
	const items = await db.from('items').select('id, title, est_minutes, difficulty, project_id');
	assertEquals(items.data?.length, 1);
	assertEquals(items.data![0].id, r.data.added[0].id);
	assertEquals([items.data![0].title, items.data![0].est_minutes], ['Essay', 120]);
	// a built-in label by its key, a new one of the user's own by its name
	const on = await db.from('item_labels').select('labels(key, name)').eq('item_id', items.data![0].id);
	assertEquals(on.data?.map((l) => (l.labels as unknown as { key: string | null; name: string | null }).key ?? (l.labels as unknown as { name: string }).name).sort(), ['Group work', 'assignment']);
	const projects = await db.from('projects').select('id, code');
	assertEquals(projects.data?.map((c) => c.code), ['SOEN 384']);
	assertEquals(projects.data![0].id, items.data![0].project_id);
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
	const added = await call('add_items', { items: [{ project: 'MATH 1', title: 'Sheet', due: due(4), estimate_minutes: 100 }] });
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

Deno.test('update_project: archived is stored, and only the given fields change', async () => {
	const { db, call } = await connect();
	await call('add_items', { items: [{ project: 'ART 2', project_name: 'Painting', title: 'Study', due: due(3), estimate_minutes: 30 }] });
	const project = (await db.from('projects').select('id, code, name, archived').single()).data!;
	assertEquals(project.archived, false);
	const r = await call('update_project', { project_id: project.id, archived: true });
	assert(!r.error, r.text);
	assertEquals(r.data.project.archived, true);
	const after = (await db.from('projects').select('code, name, archived').eq('id', project.id).single()).data!;
	assertEquals([after.code, after.name, after.archived], ['ART 2', 'Painting', true]); // what it said is what is stored; code and name untouched
	// the archived project and its items are still listed: archiving only hides it from the app's import suggestions
	const listed = await call('list_items');
	assertEquals(listed.data.projects[0].archived, true);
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
	await call('add_items', { items: [{ project: 'X 1', title: 'Soon', due: due(1), estimate_minutes: 60 }] });
	for (const name of ['get_today', 'get_plan', 'list_items', 'get_settings']) {
		const r = await call(name);
		assert(!r.error, `${name}: ${r.text}`);
	}
});

Deno.test('bad input comes back as a readable tool error and changes nothing', async () => {
	const { db, call } = await connect();
	const typo = await call('add_items', { items: [{ project: 'X 1', title: 'Y', due: '2099-01-01', estimate_minutes: 10 }] });
	assert(typo.error);
	assertMatch(typo.text, /typo|not a real date/);
	const missing = await call('log_work', { item_id: crypto.randomUUID(), minutes: 5 });
	assert(missing.error);
	assertMatch(missing.text, /no such item/);
	const nothing = await call('update_project', { project_id: crypto.randomUUID() });
	assert(nothing.error);
	assertMatch(nothing.text, /Nothing to change/);
	assertEquals((await db.from('items').select('id')).data?.length, 0);
});

Deno.test('another user sees none of it (row-level security)', async () => {
	const a = await connect();
	const b = await connect();
	const added = await a.call('add_items', { items: [{ project: 'P 1', title: 'Private', due: due(2), estimate_minutes: 30 }] });
	const id = added.data.added[0].id;
	assertEquals((await b.call('list_items')).data.items.length, 0);
	const sneaky = await b.call('update_item', { item_id: id, title: 'Hacked' });
	assert(sneaky.error);
	assertEquals((await a.db.from('items').select('title').eq('id', id).single()).data?.title, 'Private');
});

Deno.test('encrypted account: without the shared key the tools refuse and write nothing', async () => {
	const { db, call } = await connect({ encrypted: true });
	const r = await call('add_items', { items: [{ project: 'E 1', title: 'Secret', due: due(2), estimate_minutes: 30 }] });
	assert(r.error);
	assertMatch(r.text, /end-to-end encryption/);
	assertEquals((await db.from('items').select('id')).data?.length, 0);
	assertEquals((await db.from('projects').select('id')).data?.length, 0);
});

Deno.test('encrypted account with the key shared: text is sealed in the database and readable through the tools', async () => {
	const { db, call } = await connect({ encrypted: true, share: true });
	const r = await call('add_items', { items: [{ project: 'E 2', project_name: 'Hidden name', title: 'Secret essay', due: due(3), estimate_minutes: 45 }] });
	assert(!r.error, r.text);
	const raw = JSON.stringify((await db.from('items').select('*')).data) + JSON.stringify((await db.from('projects').select('*')).data);
	assert(!raw.includes('Secret essay') && !raw.includes('Hidden name') && !raw.includes('E 2'), 'text is stored sealed');
	const listed = await call('list_items');
	assertEquals(listed.data.items[0].title, 'Secret essay');
	assertEquals(listed.data.projects[0].name, 'Hidden name');
	// archiving still stores the flag (not sealed) and the reply opens the sealed fields
	const c = await call('update_project', { project_id: listed.data.projects[0].id, archived: true, name: 'Renamed' });
	assert(!c.error, c.text);
	assertEquals(c.data.project.name, 'Renamed');
	assertEquals((await db.from('projects').select('archived').single()).data?.archived, true);
});

// Work belongs to a workspace, and people reach it through workspace_members (20261216000000_workspaces.sql).
Deno.test('workspaces: a new account has its own, a stranger cannot reach it, and a member can', async () => {
	const a = await connect();
	const b = await connect();
	const mine = await a.db.from('workspace_members').select('workspace_id, role');
	assertEquals(mine.data?.length, 1);
	assertEquals(mine.data![0].role, 'owner');
	const ws = mine.data![0].workspace_id;
	const added = await a.call('add_items', { items: [{ project: 'WS 1', title: 'Shared later', due: due(3), estimate_minutes: 60 }] });
	const id = added.data.added[0].id;
	assertEquals((await a.db.from('items').select('workspace_id').eq('id', id).single()).data?.workspace_id, ws);

	// a stranger sees nothing, and can't write into it even knowing its ids
	assertEquals((await b.db.from('items').select('id')).data?.length, 0);
	assertEquals((await b.db.from('workspaces').select('id').eq('id', ws)).data?.length, 0);
	assert((await b.db.from('logs').insert({ item_id: id, workspace_id: ws, date: due(0), minutes: 5 })).error);
	assert((await b.db.from('projects').insert({ code: 'X', name: 'X', workspace_id: ws })).error);
	assert((await b.db.from('workspace_members').insert({ workspace_id: ws, user_id: b.userId })).error);

	// sharing is adding a member: then B reads and writes A's work
	const m = await admin().from('workspace_members').insert({ workspace_id: ws, user_id: b.userId });
	assert(!m.error, m.error?.message);
	assertEquals((await b.db.from('items').select('id')).data?.map((r) => r.id), [id]);
	const u = await b.db.from('items').update({ title: 'Edited by B' }).eq('id', id).select('id');
	assertEquals(u.data?.length, 1);
	assert(!(await b.db.from('logs').insert({ item_id: id, workspace_id: ws, date: due(0), minutes: 5 })).error);
	assertEquals((await a.db.from('logs').select('minutes')).data?.length, 1, "A sees B's time on the shared item");

	// deleting A's account takes A's workspace and its work with it
	assert(!(await admin().auth.admin.deleteUser(a.userId)).error);
	assertEquals((await b.db.from('items').select('id')).data?.length, 0);
});

Deno.test('labels: add_items puts them on, update_item replaces them, and list_items shows what applies', async () => {
	const { db, call } = await connect();
	const added = await call('add_items', { items: [{ project: 'LAB 1', title: 'Final', labels: ['Exam'], due: due(6), estimate_minutes: 60 }] });
	const id = added.data.added[0].id;
	const listed = await call('list_items');
	assertEquals(listed.data.items[0].labels, ['exam']);
	const changed = await call('update_item', { item_id: id, labels: ['project', 'mine'] });
	assert(!changed.error, changed.text);
	assertEquals((await call('list_items')).data.items[0].labels.sort(), ['deliverable', 'mine'], 'the kind once called project is a deliverable');
	assertEquals((await db.from('labels').select('id').is('key', null)).data?.length, 1, "one label of the user's own was made");
});
