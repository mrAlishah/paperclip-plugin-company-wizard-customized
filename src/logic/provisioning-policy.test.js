import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resolveProvisioningPolicy } from './provisioning-policy.js';
import { buildCeoAgentRuntimeConfig } from './ceo-defaults.js';

const LEGACY = {
  routineStatus: null,
  ceoHeartbeatEnabled: true,
  deferBootstrap: false,
  issueStatus: null,
  requireHireApproval: false,
};

describe('resolveProvisioningPolicy', () => {
  it('keeps legacy behavior when a preset declares nothing', () => {
    assert.deepEqual(resolveProvisioningPolicy(null), LEGACY);
    assert.deepEqual(resolveProvisioningPolicy({ name: 'fast' }), LEGACY);
    assert.deepEqual(resolveProvisioningPolicy({ provisioning: 'paused' }), LEGACY);
  });

  it('enables each idle behavior independently', () => {
    assert.deepEqual(resolveProvisioningPolicy({ provisioning: { routineStatus: 'paused' } }), {
      ...LEGACY,
      routineStatus: 'paused',
    });
    assert.deepEqual(resolveProvisioningPolicy({ provisioning: { ceoHeartbeat: false } }), {
      ...LEGACY,
      ceoHeartbeatEnabled: false,
    });
    assert.deepEqual(resolveProvisioningPolicy({ provisioning: { bootstrap: 'deferred' } }), {
      ...LEGACY,
      deferBootstrap: true,
    });
    assert.deepEqual(resolveProvisioningPolicy({ provisioning: { issueStatus: 'backlog' } }), {
      ...LEGACY,
      issueStatus: 'backlog',
    });
    assert.deepEqual(resolveProvisioningPolicy({ provisioning: { hireApproval: 'required' } }), {
      ...LEGACY,
      requireHireApproval: true,
    });
  });

  it('ignores unknown or unsafe values instead of guessing', () => {
    assert.deepEqual(
      resolveProvisioningPolicy({
        provisioning: {
          routineStatus: 'archived',
          ceoHeartbeat: 'off',
          bootstrap: 'later',
          issueStatus: 'done',
          hireApproval: true,
        },
      }),
      LEGACY,
    );
  });
});

describe('buildCeoAgentRuntimeConfig heartbeat opt-out', () => {
  it('keeps the CEO timer heartbeat on by default', () => {
    assert.equal(buildCeoAgentRuntimeConfig().heartbeat.enabled, true);
  });

  it('disables only the timer heartbeat, leaving wake-on-demand to the host default', () => {
    const { heartbeat } = buildCeoAgentRuntimeConfig({ heartbeatEnabled: false });
    assert.equal(heartbeat.enabled, false);
    assert.equal('wakeOnDemand' in heartbeat, false);
  });
});
