import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  normalizeStudioGates,
  resolveEffectiveGates,
  validateAuthorityApproval,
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
