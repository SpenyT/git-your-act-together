// "Download my data": everything the account holds, as one JSON document, built in the browser.
// Text that is encrypted on the server is decrypted here with the user's own key, so the file is
// readable whether or not they use encryption (the file itself is plain text: say so in the UI).
import { supabase } from './supabase.js';
import { FIELDS, isSealed, openRow, type Table } from './vault.js';
import { vault } from './state/vault.svelte.js';
import { localDate } from './date.js';

/** The user's own tables, in the order they appear in the file. */
export const TABLES = ['courses', 'items', 'branches', 'item_deps', 'logs', 'availability', 'day_overrides', 'pins', 'skips', 'calendars', 'busy_blocks', 'commits'] as const;
type Name = (typeof TABLES)[number];
type Rec = Record<string, unknown>;

/** Columns left out: the account id is implied, and calendar addresses are secrets sealed on the server. */
export function cleanRow(table: string, row: Rec): Rec {
	const rest = { ...row };
	delete rest.user_id;
	if (table === 'calendars') {
		delete rest.url;
		delete rest.url_sealed;
	}
	return rest;
}

export interface Export {
	app: string;
	format: 1;
	exported_at: string;
	account: { email: string };
	note: string;
	study: Rec | null;
	data: Record<Name, Rec[]>;
}

export function buildExport(email: string, study: Rec | null, tables: Record<Name, Rec[]>, now = new Date()): Export {
	return {
		app: 'Git your act together',
		format: 1,
		exported_at: now.toISOString(),
		account: { email },
		note: 'Everything this account holds. Text is decrypted, so this file is readable by anyone who has it. Calendar subscription addresses and Google Calendar access are not included.',
		study: study ? cleanRow('study', study) : null,
		data: Object.fromEntries(TABLES.map((t) => [t, tables[t].map((r) => cleanRow(t, r))])) as Export['data']
	};
}

/** All rows of a table; PostgREST answers at most 1000 per request. */
async function all(table: Name): Promise<Rec[]> {
	const out: Rec[] = [];
	for (let from = 0; ; from += 1000) {
		const { data, error } = await supabase
			.from(table)
			.select('*')
			.range(from, from + 999);
		if (error) throw new Error(error.message);
		out.push(...(data as Rec[]));
		if (data.length < 1000) return out;
	}
}

/** The signed-in user's export: what both "Download my data" and the encryption card's backup call. */
export async function downloadMine(): Promise<void> {
	const {
		data: { session }
	} = await supabase.auth.getSession();
	if (!session) throw new Error('signed out');
	await downloadMyData(session.user.id, session.user.email ?? '');
}

/** Fetches, decrypts and downloads the file. Throws if the data can't be read. */
export async function downloadMyData(userId: string, email: string): Promise<void> {
	const tables = Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await all(t)] as const))) as Record<Name, Rec[]>;
	for (const t of Object.keys(FIELDS) as Table[]) {
		const rows = tables[t];
		if (!vault.key && rows.some((r) => FIELDS[t].some((f) => isSealed(r[f])))) throw new Error('locked');
		if (vault.key) tables[t] = await Promise.all(rows.map((r) => openRow(vault.key!, userId, t, r)));
	}
	const { data: study, error } = await supabase.from('study').select('*').maybeSingle();
	if (error) throw new Error(error.message);

	const doc = buildExport(email, study as Rec | null, tables);
	const url = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }));
	const a = Object.assign(document.createElement('a'), { href: url, download: `git-your-act-together-data-${localDate()}.json` });
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
