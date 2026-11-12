import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { normalizeStudioGates } from './studio-gates.js';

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
