import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isPendingConfigFrozenError } from './pending-hire.js';

describe('isPendingConfigFrozenError', () => {
  it('recognizes the native frozen-configuration conflict', () => {
    const err = new Error(
      'PATCH /api/agents/x/instructions-bundle → 409: {"code":"pending_approval_agent_config_frozen"}',
    );
    assert.equal(isPendingConfigFrozenError(err), true);
    assert.equal(isPendingConfigFrozenError('pending_approval_agent_config_frozen'), true);
  });

  it('does not swallow other failures', () => {
    assert.equal(isPendingConfigFrozenError(new Error('403 forbidden')), false);
    assert.equal(isPendingConfigFrozenError(new Error('ECONNREFUSED')), false);
    assert.equal(isPendingConfigFrozenError(null), false);
    assert.equal(isPendingConfigFrozenError(undefined), false);
  });
});
