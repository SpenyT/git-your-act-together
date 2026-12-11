// Contract test for the assistant tools: call each tool the way the MCP server does, then read the
// database back and check that what the tool said is what was stored. The tools run in-process
// (see harness.ts). The OAuth and gate path (index.ts) is not covered here.
// Run: `npm run test:mcp` in web/ (needs local Supabase, `npm run vendor:mcp`, and Deno).
import { assert, assertEquals, assertMatch, assertNotEquals } from 'jsr:@std/assert@1';
import { admin, connect } from './harness.ts';
import { loadData } from './plan.ts';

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
	// archived work is out of the plan and out of the list, unless asked for
	const listed = await call('list_items');
	assertEquals([listed.data.projects.length, listed.data.items.length], [0, 0]);
	const all = await call('list_items', { include_archived: true });
	assertEquals(all.data.projects[0].archived, true);
	assertEquals(all.data.items.map((i: { archived: boolean }) => i.archived), [true]); // inside an archived project
});

Deno.test('update_item: an archived item leaves the list and the plan, and comes back', async () => {
	const { db, call } = await connect();
	await call('add_items', { items: [{ project: 'ART 3', title: 'Keep', due: due(3), estimate_minutes: 30 }, { project: 'ART 3', title: 'Shelve', due: due(3), estimate_minutes: 30 }] });
	const shelve = (await db.from('items').select('id').eq('title', 'Shelve').single()).data!.id;
	const r = await call('update_item', { item_id: shelve, archived: true });
	assert(!r.error, r.text);
	assertEquals((await db.from('items').select('archived').eq('id', shelve).single()).data?.archived, true);
	assertEquals((await call('list_items')).data.items.map((i: { title: string }) => i.title), ['Keep']);
	const plan = JSON.stringify((await call('get_plan')).data);
	assert(!plan.includes(shelve), 'an archived item is not planned');
	await call('update_item', { item_id: shelve, archived: false });
	assertEquals((await call('list_items')).data.items.length, 2);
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

Deno.test('a label name is at most 32 characters: longer is refused and changes nothing, by the tool and by the database', async () => {
	const { db, call } = await connect();
	const long = 'A label name that runs past thirty-two';
	const r = await call('add_items', { items: [{ project: 'LAB 2', title: 'Quiz', labels: [long], due: due(4), estimate_minutes: 30 }] });
	assert(r.error, 'a 38-character label is refused');
	assertEquals((await db.from('items').select('id')).data?.length, 0);
	assert((await db.from('labels').insert({ name: long, color: '#6E8BFF' })).error, 'the database refuses it too');
	assert(!(await db.from('labels').insert({ name: 'x'.repeat(32), color: '#6E8BFF' })).error, '32 is fine');
});

// The ground rules are the database's (supabase/migrations/20261218000000_rules.sql): any writer is
// bound by them, so these write through the user's own client, not through a tool.
async function tree(db: Awaited<ReturnType<typeof connect>>['db']) {
	const [a, b] = [crypto.randomUUID(), crypto.randomUUID()];
	const p = await db.from('projects').insert([{ id: a, code: 'A', name: 'A', color: '#6e8bff' }, { id: b, code: 'B', name: 'B', color: '#6e8bff' }]);
	assert(!p.error, p.error?.message);
	const ids = [1, 2, 3, 4].map(() => crypto.randomUUID());
	// one, two inside one, three inside two; four on its own in B
	const rows = [
		{ id: ids[0], project_id: a, parent_id: null, title: 'one', est_minutes: 10 },
		{ id: ids[1], project_id: a, parent_id: ids[0], title: 'two', est_minutes: 20 },
		{ id: ids[2], project_id: b, parent_id: ids[1], title: 'three', est_minutes: 30 },
		{ id: ids[3], project_id: b, parent_id: null, title: 'four', est_minutes: 40 }
	];
	for (const r of rows) {
		const w = await db.from('items').insert({ ...r, due_at: `${due(5)}T23:59:00Z`, difficulty: 3 });
		assert(!w.error, w.error?.message);
	}
	const get = async () => new Map(((await db.from('items').select('id, project_id, parent_id, est_minutes, status, done_at')).data ?? []).map((i) => [i.id, i]));
	return { projects: [a, b], ids, get };
}

Deno.test('db rules: items nest three levels deep, never in a loop, and a sub-item is in its parent\'s project', async () => {
	const { db } = await connect();
	const { projects, ids, get } = await tree(db);
	assertEquals((await get()).get(ids[2])!.project_id, projects[0], 'a sub-item takes its parent\'s project');
	const deeper = await db.from('items').insert({ project_id: projects[0], parent_id: ids[2], title: 'four deep', due_at: `${due(5)}T23:59:00Z`, est_minutes: 5, difficulty: 3 });
	assertEquals(deeper.error?.message, 'too_deep');
	assertEquals((await db.from('items').update({ parent_id: ids[3] }).eq('id', ids[0])).error?.message, 'too_deep', 'moving a three-level tree under another item');
	assertEquals((await db.from('items').update({ parent_id: ids[2] }).eq('id', ids[0])).error?.message, 'tree_cycle');
	assert(!(await db.from('items').update({ project_id: projects[1] }).eq('id', ids[0])).error);
	const after = await get();
	assertEquals([ids[0], ids[1], ids[2]].map((id) => after.get(id)!.project_id), [projects[1], projects[1], projects[1]], 'what is inside moves with it');
});

Deno.test('db rules: a parent\'s estimate is what is inside it added up, all the way up', async () => {
	const { db } = await connect();
	const { ids, get } = await tree(db);
	let now = await get();
	assertEquals([now.get(ids[0])!.est_minutes, now.get(ids[1])!.est_minutes], [30, 30]);
	assert(!(await db.from('items').update({ est_minutes: 50 }).eq('id', ids[2])).error);
	assert(!(await db.from('items').update({ est_minutes: 999 }).eq('id', ids[0])).error);
	now = await get();
	assertEquals([now.get(ids[0])!.est_minutes, now.get(ids[1])!.est_minutes], [50, 50], 'a write to a parent is put back');
	assert(!(await db.from('items').update({ parent_id: ids[1] }).eq('id', ids[3])).error);
	assertEquals((await get()).get(ids[0])!.est_minutes, 90, 'an item moved in adds to the chain');
	assert(!(await db.from('items').delete().eq('id', ids[2])).error);
	assertEquals((await get()).get(ids[0])!.est_minutes, 40, 'a deleted one is taken off');
});

Deno.test('db rules: status and done_at agree, closing closes what is inside, an open item reopens what it is in', async () => {
	const { db } = await connect();
	const { ids, get } = await tree(db);
	assert(!(await db.from('items').update({ status: 'done' }).eq('id', ids[0])).error);
	let now = await get();
	assert(ids.slice(0, 3).every((id) => now.get(id)!.done_at && now.get(id)!.status === 'done'), 'closed all the way down');
	assert(!(await db.from('items').update({ done_at: null }).eq('id', ids[2])).error);
	now = await get();
	assertEquals(ids.slice(0, 3).map((id) => now.get(id)!.status), ['todo', 'todo', 'todo'], 'reopened all the way up');
	assert(!(await db.from('items').update({ status: 'doing' }).eq('id', ids[3])).error);
	assertEquals((await get()).get(ids[3])!.done_at, null);
});

Deno.test('db rules: a wait is never on an item\'s own parent or sub-item, and never closes a loop', async () => {
	const { db } = await connect();
	const { ids } = await tree(db);
	const wait = (item_id: string, on_item: string) => db.from('deps').insert({ item_id, on_item });
	assertEquals((await wait(ids[2], ids[0])).error?.message, 'own_tree');
	assertEquals((await wait(ids[0], ids[1])).error?.message, 'own_tree');
	assert(!(await wait(ids[3], ids[2])).error);
	assertEquals((await wait(ids[2], ids[3])).error?.message, 'dep_cycle');
	const builtin = await db.from('labels').delete().eq('key', 'exam').select('id');
	assertEquals(builtin.data?.length, 0, 'a built-in label stays');
});

Deno.test('update_item and add_items: parent_id nests, and a broken rule is said plainly', async () => {
	const { db, call } = await connect();
	const top = (await call('add_items', { items: [{ project: 'NEST', title: 'Report', due: due(6), estimate_minutes: 60 }] })).data.added[0].id;
	const mid = (await call('add_items', { items: [{ parent_id: top, title: 'Draft', due: due(6), estimate_minutes: 30 }] })).data.added[0].id;
	const low = (await call('add_items', { items: [{ parent_id: mid, title: 'Outline', due: due(6), estimate_minutes: 15 }] })).data.added[0].id;
	assertEquals((await db.from('items').select('est_minutes').eq('id', top).single()).data?.est_minutes, 15);
	const deep = await call('add_items', { items: [{ parent_id: low, title: 'Too far', due: due(6), estimate_minutes: 5 }] });
	assert(deep.error);
	assertEquals(deep.text, 'Items and projects nest at most three levels deep.');
	const out = await call('update_item', { item_id: low, parent_id: null });
	assert(!out.error, out.text);
	assertEquals((await db.from('items').select('parent_id').eq('id', low).single()).data?.parent_id, null);
	const done = await call('update_item', { item_id: top, done: true });
	assert(!done.error, done.text);
	assertEquals((await db.from('items').select('status').eq('id', mid).single()).data?.status, 'done', 'closing it closed what is inside');
});

Deno.test('db rules: projects nest three levels deep, never in a loop, and a code is unique among siblings', async () => {
	const { db } = await connect();
	const [a, b, c, d] = [1, 2, 3, 4].map(() => crypto.randomUUID());
	const make = (id: string, code: string, parent_id: string | null) => db.from('projects').insert({ id, code, name: code, color: '#6e8bff', parent_id });
	assert(!(await make(a, 'TOP', null)).error);
	assert(!(await make(b, 'labs', a)).error);
	assert(!(await make(c, 'week1', b)).error);
	assertEquals((await make(d, 'day1', c)).error?.message, 'too_deep');
	assertEquals((await db.from('projects').update({ parent_id: c }).eq('id', a)).error?.message, 'tree_cycle');
	assert(!(await make(d, 'labs', null)).error, 'the same code at the top is another project');
	assertEquals((await db.from('projects').update({ parent_id: c }).eq('id', d)).error?.message, 'too_deep', 'moving under a third level');
	assert((await make(crypto.randomUUID(), 'labs', a)).error, 'two sub-projects with one code in the same place');
	// deleting a project takes what is inside it
	assert(!(await db.from('projects').delete().eq('id', a)).error);
	assertEquals((await db.from('projects').select('id')).data?.map((x) => x.id), [d]);
});

Deno.test('add_items and update_project: a path makes sub-projects, and a project can move, take a note and labels', async () => {
	const { db, call } = await connect();
	const r = await call('add_items', { items: [{ project: 'MATH 221/labs/week 1', title: 'Lab 1', due: due(4), estimate_minutes: 60 }, { project: 'MATH 221/labs', title: 'Lab report', due: due(6), estimate_minutes: 30 }] });
	assert(!r.error, r.text);
	assertEquals(r.data.created_projects, ['MATH 221', 'labs', 'week 1']);
	const projects = (await db.from('projects').select('id, code, parent_id')).data!;
	const by = (code: string) => projects.find((x) => x.code === code)!;
	assertEquals([by('labs').parent_id, by('week 1').parent_id], [by('MATH 221').id, by('labs').id]);
	const items = (await db.from('items').select('title, project_id')).data!;
	assertEquals(items.find((i) => i.title === 'Lab 1')?.project_id, by('week 1').id);
	assertEquals(items.find((i) => i.title === 'Lab report')?.project_id, by('labs').id);
	const deep = await call('add_items', { items: [{ project: 'MATH 221/labs/week 1/day 1', title: 'x', due: due(4), estimate_minutes: 5 }] });
	assert(deep.error);

	const moved = await call('update_project', { project_id: by('week 1').id, parent: null, note: 'Weekly labs', labels: ['reading'] });
	assert(!moved.error, moved.text);
	assertEquals([moved.data.project.parent_id, moved.data.project.note], [null, 'Weekly labs']);
	const tagged = await db.from('project_labels').select('labels(key)').eq('project_id', by('week 1').id);
	assertEquals(tagged.data?.map((l) => (l.labels as unknown as { key: string }).key), ['reading']);
	const listed = await call('list_items');
	assertEquals(listed.data.projects.find((x: { code: string }) => x.code === 'labs').parent_id, by('MATH 221').id);
	const loop = await call('update_project', { project_id: by('MATH 221').id, parent: 'MATH 221/labs' });
	assert(loop.error);
	assertEquals(loop.text, 'That would put something inside itself or inside something it contains.');
});

Deno.test('db rules: projects wait and are waited on, never on what holds them, and never in a loop through a project', async () => {
	const { db } = await connect();
	const [top, labs, exams, other, empty, l1, e1, o1] = [1, 2, 3, 4, 5, 6, 7, 8].map(() => crypto.randomUUID());
	const projects: [string, string, string | null][] = [[top, 'TOP', null], [labs, 'labs', top], [exams, 'exams', top], [other, 'OTHER', null], [empty, 'empty', other]];
	for (const [id, code, parent_id] of projects) assert(!(await db.from('projects').insert({ id, code, name: code, color: '#6e8bff', parent_id })).error);
	for (const [id, project_id] of [[l1, labs], [e1, exams], [o1, other]]) {
		const r = await db.from('items').insert({ id, title: id, project_id, due_at: `${due(5)}T23:59:00Z`, est_minutes: 60, difficulty: 3 });
		assert(!r.error, r.error?.message);
	}
	type End = { item_id?: string; project_id?: string; on_item?: string; on_project?: string };
	const wait = (from: End, on: End) => db.from('deps').insert({ ...from, ...on });
	assertEquals((await wait({ project_id: top }, { on_project: top })).error?.message, 'self_ref');
	assertEquals((await wait({ item_id: l1 }, { on_project: labs })).error?.message, 'own_tree', 'an item on its own project');
	assertEquals((await wait({ item_id: l1 }, { on_project: top })).error?.message, 'own_tree', 'or the one above it');
	assertEquals((await wait({ project_id: top }, { on_project: labs })).error?.message, 'own_tree', 'a project on its sub-project');
	assertEquals((await wait({ project_id: top }, { on_item: e1 })).error?.message, 'own_tree', 'a project on an item in it');
	assert(!(await wait({ item_id: o1 }, { on_project: labs })).error, 'an item on a project elsewhere');
	assert(!(await wait({ item_id: o1 }, { on_item: e1 })).error, 'and on work in a second sub-project: a merge');
	assert((await wait({ item_id: o1 }, { on_item: e1 })).error, 'once');
	assertEquals((await wait({ item_id: l1 }, { on_item: o1 })).error?.message, 'dep_cycle', 'o1 waits on all of labs');
	assertEquals((await wait({ project_id: labs }, { on_item: o1 })).error?.message, 'dep_cycle', 'so labs cannot wait on o1');
	assertEquals((await wait({ project_id: top }, { on_project: other })).error?.message, 'dep_cycle', 'nor top on the project o1 is in');
	assert(!(await wait({ project_id: empty }, { on_project: labs })).error, 'an empty project holds no work, so it closes no loop');
	// deleting a project takes the waits on it and by it
	assert(!(await db.from('projects').delete().eq('id', labs)).error);
	assertEquals((await db.from('deps').select('on_item, on_project')).data, [{ on_item: e1, on_project: null }]);
});

Deno.test('waits_on: items and projects wait on items and projects, list_items shows it, and a refused wait changes nothing', async () => {
	const { db, call } = await connect();
	const chem = await call('add_items', { items: [{ project: 'CHEM/labs', title: 'Lab 1', due: due(4), estimate_minutes: 60 }, { project: 'CHEM/exams', title: 'Final', due: due(9), estimate_minutes: 120 }] });
	assert(!chem.error, chem.text);
	const [lab, fin] = chem.data.added.map((x: { id: string }) => x.id);
	const essay = await call('add_items', { items: [{ project: 'PHIL', title: 'Essay', due: due(8), estimate_minutes: 90, waits_on: ['CHEM/labs', fin] }] });
	assert(!essay.error, essay.text);
	const essayId = essay.data.added[0].id;
	const projects = (await db.from('projects').select('id, code')).data!;
	const id = (code: string) => projects.find((x) => x.code === code)!.id;
	const rows = await db.from('deps').select('item_id, on_item, on_project').eq('item_id', essayId);
	assertEquals(rows.data?.map((d) => d.on_item ?? d.on_project).sort(), [fin, id('labs')].sort(), 'a merge across two sub-projects');

	const phil = await call('update_project', { project_id: id('PHIL'), waits_on: [lab] });
	assert(!phil.error, phil.text);
	assertEquals(phil.data.waits_on, [lab]);
	const listed = await call('list_items');
	assertEquals(listed.data.projects.find((x: { code: string }) => x.code === 'PHIL').waits_on, [lab]);
	assertEquals(listed.data.items.find((x: { id: string }) => x.id === essayId).waits_on.sort(), [fin, id('labs')].sort());

	// CHEM waiting on PHIL would close a loop (the essay waits on CHEM's labs): refused, nothing written
	const loop = await call('update_project', { project_id: id('CHEM'), waits_on: ['PHIL'] });
	assert(loop.error);
	assertEquals(loop.text, 'That wait would close a loop: what it would wait on already waits on it, directly or through a project.');
	assertEquals((await db.from('deps').select('id').eq('project_id', id('CHEM'))).data?.length, 0);
	const own = await call('update_item', { item_id: lab, waits_on: ['CHEM'] });
	assertEquals(own.text, 'Nothing can wait on what it is inside (its parent item, its project) or on what is inside it.');
	assert((await call('update_item', { item_id: essayId, waits_on: ['NOPE/x'] })).error);
	assertEquals((await db.from('deps').select('id').eq('item_id', essayId)).data?.length, 2, 'a bad request changed nothing');
	const cleared = await call('update_item', { item_id: essayId, waits_on: [] });
	assert(!cleared.error, cleared.text);
	assertEquals((await db.from('deps').select('id').eq('item_id', essayId)).data?.length, 0);
});

// The server answers at most 1000 rows a request: without paging, a busy account lost every item past the first 1000
// from the plan and from every tool that reads it.
Deno.test('loadData reads every row of a table past the 1000 the server sends at once', async () => {
	const { db } = await connect();
	const project = crypto.randomUUID();
	assert(!(await db.from('projects').insert({ id: project, code: 'BIG', name: 'Big', color: '#6e8bff' })).error);
	const rows = Array.from({ length: 1001 }, (_, i) => ({ project_id: project, title: `Item ${i + 1}`, est_minutes: 30, difficulty: 3, due_at: `${due(30)}T23:59:00Z` }));
	const w = await db.from('items').insert(rows);
	assert(!w.error, w.error?.message);
	assertEquals((await loadData(db)).items.length, 1001);
});
