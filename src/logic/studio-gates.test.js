import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  normalizeStudioGates,
  resolveEffectiveGates,
  refreshManagedText,
  syncManagedBlocks,
  validateAuthorityApproval,
  wrapManagedBlock,
} from './studio-gates.js';

describe('normalizeStudioGates', () => {
  it('defaults both gates to human', () => {
    assert.deepEqual(normalizeStudioGates(), { gate1: 'human', gate2: 'human', warnings: [] });
    assert.deepEqual(normalizeStudioGates(null, 'auto'), {
      gate1: 'human',
      gate2: 'human',
      warnings: [],
    });
  });

  it('configures each gate independently, later layers winning per gate', () => {
    assert.deepEqual(normalizeStudioGates({ gate1: 'delegated' }, { gate2: 'auto' }), {
      gate1: 'delegated',
      gate2: 'auto',
      warnings: [],
    });
    assert.deepEqual(normalizeStudioGates({ gate1: 'auto', gate2: 'auto' }, { gate1: 'human' }), {
      gate1: 'human',
      gate2: 'auto',
      warnings: [],
    });
  });

  it('never loosens a gate on an invalid value', () => {
    const result = normalizeStudioGates({ gate1: 'delegated' }, { gate1: 'AUTO', gate2: 'skip' });
    assert.equal(result.gate1, 'delegated');
    assert.equal(result.gate2, 'human');
    assert.equal(result.warnings.length, 2);
  });
});

describe('resolveEffectiveGates (fail closed)', () => {
  const NOW = new Date('2026-11-12T12:00:00Z');
  const approved = {
    version: 'v1.0',
    approvedBy: 'Operator',
    approvedAt: '2026-11-10',
    confirmed: true,
  };

  it('keeps human gates without needing any authority', () => {
    const r = resolveEffectiveGates({ gate1: 'human', gate2: 'human' }, null, NOW);
    assert.equal(r.gate1, 'human');
    assert.equal(r.gate2, 'human');
    assert.deepEqual(r.warnings, []);
    assert.equal(r.authority, null);
  });

  it('falls back to human per gate when delegated/auto lack approved authority', () => {
    const r = resolveEffectiveGates({ gate1: 'delegated', gate2: 'auto' }, null, NOW);
    assert.deepEqual([r.gate1, r.gate2], ['human', 'human']);
    assert.deepEqual(r.requested, { gate1: 'delegated', gate2: 'auto' });
    assert.equal(r.warnings.length, 2);
  });

  it('applies delegated/auto only with a complete, confirmed, past-dated approval', () => {
    const ok = resolveEffectiveGates({ gate1: 'delegated', gate2: 'human' }, approved, NOW);
    assert.deepEqual([ok.gate1, ok.gate2], ['delegated', 'human']);
    assert.deepEqual(ok.authority, {
      version: 'v1.0',
      approvedBy: 'Operator',
      approvedAt: '2026-11-10',
    });
    for (const bad of [
      { ...approved, confirmed: false },
      { ...approved, version: '' },
      { ...approved, version: '../x' },
      { ...approved, approvedBy: '  ' },
      { ...approved, approvedAt: '2026-02-30' },
      { ...approved, approvedAt: 'yesterday' },
      { ...approved, approvedAt: '2027-01-01' },
    ]) {
      const r = resolveEffectiveGates({ gate1: 'auto' }, bad, NOW);
      assert.equal(r.gate1, 'human', JSON.stringify(bad));
      assert.equal(r.authority, null);
    }
  });

  it('keeps operator text to one plain line', () => {
    const r = validateAuthorityApproval({ ...approved, approvedBy: 'Op\n| `x` <b>' }, NOW);
    assert.equal(r.valid, true);
    assert.equal(r.authority.approvedBy, 'Op    x   b');
  });
});

describe('syncManagedBlocks', () => {
  const block = (id, body) =>
    `<!-- wizard-managed:${id} -->\n${body}\n<!-- /wizard-managed:${id} -->`;
  const generated = `# Matrix\n\n${block('status', '| Status | approved |')}\n\nBody\n\n${block('log', '| v1 |')}\n`;

  it('refreshes stale managed blocks and keeps operator edits outside them', () => {
    const edited = `# Matrix\n\n${block('status', '| Status | draft |')}\n\nBody with a budget of 500\n\n${block('log', '| draft |')}\n`;
    const out = syncManagedBlocks(edited, generated);
    assert.ok(out.includes('| Status | approved |'));
    assert.ok(out.includes('| v1 |'));
    assert.ok(out.includes('Body with a budget of 500'));
    assert.ok(!out.includes('draft'));
  });

  it('re-inserts a deleted managed block below the title', () => {
    const out = syncManagedBlocks('# Matrix\n\nOperator text only\n', generated);
    assert.ok(out.startsWith(`# Matrix\n\n${block('status', '| Status | approved |')}`));
    assert.ok(out.includes(block('log', '| v1 |')));
    assert.ok(out.includes('Operator text only'));
  });

  it('is a no-op for files without managed blocks and safe with $ in content', () => {
    assert.equal(syncManagedBlocks('plain edit', 'plain'), 'plain edit');
    const priced = `# M\n\n${block('status', '| Budget | $& $1 |')}\n`;
    assert.equal(syncManagedBlocks(`# M\n\n${block('status', 'old')}\n`, priced), priced);
  });
});

describe('refreshManagedText (reused bootstrap issue)', () => {
  const gates = (mode) =>
    `<!-- wizard-managed:studio-gates -->\nGate 1: ${mode}\n<!-- /wizard-managed:studio-gates -->`;
  const bootstrap = (dir, mode) =>
    wrapManagedBlock('bootstrap', `# Bootstrap\n\nFiles: ${dir}\n\n${gates(mode)}\n`);

  it('replaces the stale Wizard block and keeps operator text around it', () => {
    const first = bootstrap('/companies/Acme', 'human');
    const edited = `Operator note: start after Monday.\n\n${first}\nOperator footer.\n`;
    const next = bootstrap('/companies/Acme2', 'delegated');
    const refreshed = refreshManagedText(edited, next, 'bootstrap');
    assert.equal(refreshed, `Operator note: start after Monday.\n\n${next}\nOperator footer.\n`);
    assert.doesNotMatch(refreshed, /companies\/Acme\n/);
    assert.equal(refreshed.match(/<!-- wizard-managed:studio-gates -->/g).length, 1);
  });

  it('is idempotent: a second identical run changes nothing', () => {
    const next = bootstrap('/companies/Acme2', 'human');
    const once = refreshManagedText(
      `Note\n${bootstrap('/companies/Acme', 'human')}`,
      next,
      'bootstrap',
    );
    assert.equal(refreshManagedText(once, next, 'bootstrap'), once);
    assert.equal(refreshManagedText(next, next, 'bootstrap'), next);
  });

  it('replaces a block truncated by company export, keeping operator text before it', () => {
    const next = bootstrap('/companies/Import', 'human');
    const truncated = `Operator note\n\n<!-- wizard-managed:bootstrap -->\n# Bootstrap\n\nFiles: /companies/Sou`;
    assert.equal(refreshManagedText(truncated, next, 'bootstrap'), `Operator note\n\n${next}`);
    assert.equal(
      refreshManagedText(refreshManagedText(truncated, next, 'bootstrap'), next, 'bootstrap'),
      `Operator note\n\n${next}`,
    );
  });

  it('leaves text without a Wizard block untouched (legacy or operator-owned)', () => {
    const next = bootstrap('/companies/Acme2', 'human');
    assert.equal(
      refreshManagedText(
        `# Bootstrap\n\nFiles: /companies/Acme\n\n${gates('human')}\n`,
        next,
        'bootstrap',
      ),
      null,
    );

    assert.equal(refreshManagedText(undefined, next, 'bootstrap'), null);
  });
});
