import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import ts from 'typescript-eslint';

// Lint for the web app: recommended rules for JavaScript, TypeScript and Svelte. Formatting is not
// linted here (there is no repo-wide formatter yet), only things that are likely mistakes.
export default defineConfig(
	// generated or built output
	globalIgnores(['build/', '.svelte-kit/', 'node_modules/', 'src/lib/paraglide/', 'src/lib/engine/pkg/', 'test-results/', 'playwright-report/']),
	// an eslint-disable that no longer suppresses anything is a leftover: fail instead of warn
	{ linterOptions: { reportUnusedDisableDirectives: 'error' } },
	js.configs.recommended,
	ts.configs.recommended,
	svelte.configs.recommended,
	{ languageOptions: { globals: { ...globals.browser, ...globals.node } } },
	{
		files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
		languageOptions: { parserOptions: { parser: ts.parser, extraFileExtensions: ['.svelte'] } }
	},
	{
		rules: {
			// Links here are plain '/path' hrefs. resolve() only matters for an app served under a base
			// path, and this one is served at the root, so the rule would add noise to every link.
			'svelte/no-navigation-without-resolve': 'off',
			// Flags every new Map/Set/URL in a component. Ours are local scratch lookups built inside a
			// $derived or a function and never kept as reactive state, so SvelteMap would only cost.
			'svelte/prefer-svelte-reactivity': 'off'
		}
	},
	{
		// This test's regular expression lists the invisible characters on purpose: it is what stops
		// them appearing anywhere else.
		files: ['src/invisible.test.ts'],
		rules: { 'no-irregular-whitespace': 'off' }
	}
);
