// The shape of the "Download my data" file. No imports, so it is unit-tested without Supabase.
/** The user's own tables, in the order they appear in the file. */
export const TABLES = ['projects', 'items', 'branches', 'item_deps', 'logs', 'availability', 'day_overrides', 'pins', 'skips', 'calendars', 'busy_blocks', 'commits', 'labels', 'item_labels', 'project_labels'] as const;
export type Name = (typeof TABLES)[number];
export type Rec = Record<string, unknown>;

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
