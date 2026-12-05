// Names for values stored in the database (built-in labels), so every screen says them the same way.
import { m } from './paraglide/messages.js';
import type { Kind } from './engine/index.js';
import type { Row } from './supabase.js';

const KIND: Record<Kind, () => string> = {
	exam: m.kind_exam,
	assignment: m.kind_assignment,
	reading: m.kind_reading,
	deliverable: m.kind_deliverable,
	other: m.kind_other
};
/** A built-in label's name in the reader's language; nothing for an item that has none. */
export const kindLabel = (k: string | null): string => (k ? (KIND[k as Kind] ?? m.kind_other)() : '');
/** A label's name: a built-in one's in the reader's language, the user's own as they wrote it. */
export const labelName = (l: Pick<Row<'labels'>, 'key' | 'name'>): string => (l.key ? kindLabel(l.key) : (l.name ?? ''));
