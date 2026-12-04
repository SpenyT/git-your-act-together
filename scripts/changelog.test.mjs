import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, nextVersion, notes, groupLabels } from './changelog.mjs';

test('parse reads type, scope, text and breaking', () => {
	assert.deepEqual(parse('feat(board): a Board tab (#12)'), { type: 'feat', scope: 'board', text: 'a Board tab', breaking: false });
	assert.deepEqual(parse('fix: stop the flake'), { type: 'fix', scope: '', text: 'stop the flake', breaking: false });
	assert.equal(parse('feat(api)!: drop v1').breaking, true);
	assert.equal(parse('Merge pull request #14 from SpenyT/dev'), null);
	assert.equal(parse('Revert "feat(timer): x"'), null);
});

test('nextVersion: no tag yet starts at 0.1.0', () => {
	assert.equal(nextVersion(null, []), '0.1.0');
});

test('nextVersion: before 1.0 a feat or a breaking change bumps minor, a fix bumps patch', () => {
	const feat = parse('feat: a');
	const fix = parse('fix: b');
	const brk = parse('fix!: c');
	assert.equal(nextVersion('0.1.0', [fix]), '0.1.1');
	assert.equal(nextVersion('0.1.3', [fix, feat]), '0.2.0');
	assert.equal(nextVersion('0.1.3', [brk]), '0.2.0');
	assert.equal(nextVersion('0.1.3', []), '0.1.4');
});

test('nextVersion: from 1.0 a breaking change bumps major', () => {
	assert.equal(nextVersion('1.2.3', [parse('feat!: x')]), '2.0.0');
	assert.equal(nextVersion('1.2.3', [parse('feat: x')]), '1.3.0');
});

test('notes groups visible commits and hides the rest', () => {
	const commits = ['feat(board): a Board tab', 'fix(today): toolbar width', 'ci: shard e2e', 'chore: bump', 'perf: faster plan'].map(parse);
	const md = notes(commits, 'en');
	assert.match(md, /### Added\n- \*\*board:\*\* a Board tab/);
	assert.match(md, /### Fixed\n- \*\*today:\*\* toolbar width/);
	assert.match(md, /### Improved\n- faster plan/);
	assert.doesNotMatch(md, /shard|bump/);
});

test('notes says Maintenance when nothing is user-visible, and translates headings', () => {
	assert.equal(notes([parse('ci: x')], 'en'), 'Maintenance and internal improvements.\n');
	assert.match(notes([parse('fix: x')], 'fr'), /### Corrections/);
	assert.equal(groupLabels.fr.feat, 'Ajouts');
});
