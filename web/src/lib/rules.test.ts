import { expect, test } from 'vitest';
import { RULES } from './engine/index.js';
import { ruleMessage } from './rules.js';

const messageFiles = import.meta.glob<string>('/messages/*.json', { query: '?raw', import: 'default', eager: true });

// The engine and the database refuse a change with a rule code; the page says it as a sentence.
test('every rule code has a sentence in English and in French', () => {
	for (const lang of ['en', 'fr']) {
		const messages = JSON.parse(messageFiles[`/messages/${lang}.json`]) as Record<string, string>;
		for (const code of RULES) expect(messages[`rule_${code}`], `${lang}: rule_${code}`).toBeTruthy();
	}
	expect(ruleMessage('dep_cycle')).toMatch(/loop/);
	expect(ruleMessage('some other database error')).toBeNull();
});
