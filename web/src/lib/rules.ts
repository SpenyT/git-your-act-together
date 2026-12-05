import { m } from './paraglide/messages.js';
import { RULES } from './engine/index.js';

const sentences = m as unknown as Record<string, (() => string) | undefined>;

/**
 * A refused change as a sentence in the app's language: a rule code from the engine, or from the
 * database, which raises it as the error's message (20261218000000_rules.sql). Null for anything else.
 */
export function ruleMessage(code: string): string | null {
	return (RULES as readonly string[]).includes(code) ? (sentences[`rule_${code}`]?.() ?? null) : null;
}
