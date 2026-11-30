// Translated labels for values stored in the database (item kinds), so every screen names them the same way.
import { m } from './paraglide/messages.js';
import type { Kind } from './engine/index.js';

const KIND: Record<Kind, () => string> = {
	exam: m.kind_exam,
	assignment: m.kind_assignment,
	reading: m.kind_reading,
	project: m.kind_project,
	other: m.kind_other
};
export const kindLabel = (k: string): string => (KIND[k as Kind] ?? m.kind_other)();
