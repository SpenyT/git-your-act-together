// Seeds one account with a heavy, realistic workload for the perf benchmark (bench.mjs):
// ~1200 items across 60 projects, a third of them sub-projects (two levels deep), parents with
// subtasks, items with no project, a backlog with no due date, waits between items and projects,
// labels and logged work. Deterministic: the same seed gives the same data, so runs compare.
//
//   node scripts/perf/seed.mjs [--items 1200] [--email perf@example.com]
//
// Talks to VITE_SUPABASE_URL from the environment or web/.env.local (the local stack by default).
// The account is wiped and reseeded each time. Prints the credentials bench.mjs signs in with.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { createClient } from '@supabase/supabase-js';


export function env() {
	const vars = { ...process.env };
	if (!vars.VITE_SUPABASE_URL) {
		for (const line of readFileSync(new URL('../../.env.local', import.meta.url), 'utf8').split(/\r?\n/)) {
			const i = line.indexOf('=');
			if (i > 0 && !line.startsWith('#')) vars[line.slice(0, i).trim()] = line.slice(i + 1).trim();
		}
	}
	return { url: vars.VITE_SUPABASE_URL, key: vars.VITE_SUPABASE_ANON_KEY };
}

// a small seeded PRNG (mulberry32): the same data every run
let s = 1200;
const rnd = () => {
	s = (s + 0x6d2b79f5) | 0;
	let t = Math.imul(s ^ (s >>> 15), 1 | s);
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (a) => a[Math.floor(rnd() * a.length)];
const uuid = () => crypto.randomUUID();
const WORDS = ['Draft', 'Review', 'Fix', 'Write', 'Plan', 'Test', 'Ship', 'Read', 'Outline', 'Refactor', 'Design', 'Prepare', 'Study', 'Measure', 'Present'];
const NOUNS = ['report', 'chapter', 'API', 'slides', 'budget', 'onboarding', 'lab', 'essay', 'migration', 'survey', 'release notes', 'demo', 'midterm', 'dashboard', 'contract'];
const title = (i) => `${pick(WORDS)} ${pick(NOUNS)} #${i + 1}`;

/** In batches: PostgREST and the server's rule triggers are happier with a few hundred rows a call. */
async function insert(db, table, rows, size = 250) {
	for (let i = 0; i < rows.length; i += size) {
		const { error } = await db.from(table).insert(rows.slice(i, i + size));
		if (error) throw new Error(`${table}: ${error.message}`);
	}
}

async function account(db, email) {
	const password = 'perf-bench-password';
	let r = await db.auth.signInWithPassword({ email, password });
	if (r.error) r = await db.auth.signUp({ email, password });
	if (r.error || !r.data.session) throw new Error(`sign-in failed: ${r.error?.message ?? 'no session'}`);
	return { email, password, userId: r.data.user.id };
}

async function main() {
	const { values: args } = parseArgs({ options: { items: { type: 'string', default: '1200' }, email: { type: 'string', default: 'perf@example.com' } } });
	const ITEMS = Number(args.items);
	const { url, key } = env();
	const db = createClient(url, key, { auth: { persistSession: false } });
	const creds = await account(db, args.email);
	const t0 = performance.now();

	// wipe: projects and items cascade to everything hanging off them
	for (const t of ['deps', 'logs', 'items', 'projects']) {
		const { error } = await db.from(t).delete().not('id', 'is', null);
		if (error) throw new Error(`wipe ${t}: ${error.message}`);
	}
	await db.from('vault').upsert({ user_id: creds.userId }); // the encryption question, answered (skipped)

	// 40 top projects, 20 sub-projects: 14 one level down, 6 two levels down
	const projects = [];
	for (let i = 0; i < 40; i++) projects.push({ id: uuid(), code: `P${i + 1}`, name: `Project ${i + 1}`, parent_id: null });
	for (let i = 0; i < 14; i++) projects.push({ id: uuid(), code: `S${i + 1}`, name: `Sub-project ${i + 1}`, parent_id: projects[i].id });
	for (let i = 0; i < 6; i++) projects.push({ id: uuid(), code: `SS${i + 1}`, name: `Sub-sub-project ${i + 1}`, parent_id: projects[40 + i].id });
	await insert(db, 'projects', projects);

	const day = 86_400_000;
	const now = Date.now();
	// top-level items: 1 in 10 has no project, 15% are backlog (no due date), due dates spread over ~3 months (a few overdue)
	const tops = [];
	const kidsTarget = Math.round(ITEMS * 0.3);
	for (let i = 0; i < ITEMS - kidsTarget; i++) {
		const due = rnd() < 0.15 ? null : new Date(now + Math.round(-5 + rnd() * 95) * day).toISOString();
		tops.push({
			id: uuid(),
			project_id: rnd() < 0.1 ? null : pick(projects).id,
			title: title(i),
			due_at: due,
			est_minutes: pick([15, 30, 30, 45, 60, 90, 120, 180]),
			difficulty: 1 + Math.floor(rnd() * 5),
			status: pick(['todo', 'todo', 'todo', 'doing', 'review', 'done']),
			priority: 1 + Math.floor(rnd() * 4)
		});
	}
	await insert(db, 'items', tops);

	// subtasks: 2–5 under a parent, and a few of those get their own (a third level)
	const kids = [];
	for (const p of tops.slice(0, 150)) {
		for (let k = 0, n = 2 + Math.floor(rnd() * 4); k < n && kids.length < kidsTarget; k++)
			kids.push({ id: uuid(), parent_id: p.id, title: `Step ${k + 1}: ${title(kids.length)}`, est_minutes: pick([15, 30, 45]), difficulty: 1 + Math.floor(rnd() * 5), status: pick(['todo', 'todo', 'doing', 'done']) });
	}
	const grand = [];
	for (const k of kids.slice(0, 40)) {
		if (kids.length + grand.length >= kidsTarget) break;
		grand.push({ id: uuid(), parent_id: k.id, title: `Detail of ${k.title}`, est_minutes: 15, difficulty: 2, status: 'todo' });
	}
	await insert(db, 'items', kids);
	await insert(db, 'items', grand);

	// waits: item on item, item on project, project on project (the server walks the tree per row: small batches)
	const dated = tops.filter((t) => t.due_at);
	const deps = [];
	for (let i = 0; i < 60; i++) deps.push({ item_id: dated[200 + i].id, on_item: dated[i].id });
	for (let i = 0; i < 15; i++) deps.push({ item_id: dated[300 + i].id, on_project: projects[20 + i].id });
	for (let i = 0; i < 8; i++) deps.push({ project_id: projects[i].id, on_project: projects[30 + i].id });
	await insert(db, 'deps', deps, 20);

	// labels: four of the user's own, on items and projects
	const labels = ['urgent', 'waiting on client', 'deep work', 'admin'].map((name, i) => ({ id: uuid(), name, color: ['#e5484d', '#f5a524', '#6e8bff', '#3cc8c8'][i] }));
	await insert(db, 'labels', labels);
	await insert(db, 'item_labels', tops.filter(() => rnd() < 0.3).map((t) => ({ item_id: t.id, label_id: pick(labels).id })));
	await insert(db, 'project_labels', projects.slice(0, 15).map((p) => ({ project_id: p.id, label_id: pick(labels).id })));

	// logged work: the last three weeks
	const logs = [];
	for (let i = 0; i < 500; i++) logs.push({ item_id: pick(tops).id, date: new Date(now - Math.floor(rnd() * 21) * day).toISOString().slice(0, 10), minutes: pick([15, 25, 30, 50, 60]) });
	await insert(db, 'logs', logs);

	const total = tops.length + kids.length + grand.length;
	const out = new URL('../../.perf/account.json', import.meta.url);
	mkdirSync(new URL('.', out), { recursive: true });
	writeFileSync(out, JSON.stringify({ ...creds, items: total, projects: projects.length }, null, 2));
	console.log(`seeded ${args.email}: ${total} items (${kids.length + grand.length} subtasks), ${projects.length} projects (20 nested), ${deps.length} waits, ${logs.length} logs in ${Math.round(performance.now() - t0)} ms`);
}

if (import.meta.main) await main();
