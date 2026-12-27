import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolveProvisioningDefaults } from './provisioning-defaults.js';
import {
  buildCeoAdapterConfig,
  buildWorkerAdapterConfig,
  buildCeoAgentRuntimeConfig,
} from './ceo-defaults.js';

describe('resolveProvisioningDefaults', () => {
  it('idle preset pauses routines, disables heartbeat and permission bypass', () => {
    assert.deepEqual(resolveProvisioningDefaults({ provisioning: { idleByDefault: true } }), {
      idle: true,
      routineStatus: 'paused',
      ceoHeartbeatEnabled: false,
      permissionBypass: false,
      skipModuleIssues: true,
    });
  });

  it('missing or false flag keeps current behavior', () => {
    for (const meta of [null, undefined, {}, { provisioning: { idleByDefault: false } }]) {
      assert.deepEqual(resolveProvisioningDefaults(meta), {
        idle: false,
        routineStatus: 'active',
        ceoHeartbeatEnabled: true,
        permissionBypass: true,
        skipModuleIssues: false,
      });
    }
  });
});

describe('ceo-defaults options', () => {
  it('buildCeoAgentRuntimeConfig honors heartbeatEnabled', () => {
    assert.equal(buildCeoAgentRuntimeConfig({ heartbeatEnabled: false }).heartbeat.enabled, false);
    assert.equal(buildCeoAgentRuntimeConfig().heartbeat.enabled, true);
    assert.equal(buildCeoAgentRuntimeConfig().heartbeat.intervalSec, 3600);
  });

  it('permissionBypass:false omits sandbox/permission bypass flags for both adapters', () => {
    for (const type of ['codex_local', 'claude_local']) {
      for (const build of [buildCeoAdapterConfig, buildWorkerAdapterConfig]) {
        const off = build({ userCeoAdapter: { type }, companyDir: '/c', permissionBypass: false });
        assert.equal(off.dangerouslyBypassApprovalsAndSandbox, undefined);
        assert.equal(off.dangerouslySkipPermissions, undefined);
      }
    }
  });

  it('bypass flags remain the default for existing presets', () => {
    const codex = buildCeoAdapterConfig({
      userCeoAdapter: { type: 'codex_local' },
      companyDir: '/c',
    });
    const claude = buildCeoAdapterConfig({
      userCeoAdapter: { type: 'claude_local' },
      companyDir: '/c',
    });
    assert.equal(codex.dangerouslyBypassApprovalsAndSandbox, true);
    assert.equal(claude.dangerouslySkipPermissions, true);
  });
});
