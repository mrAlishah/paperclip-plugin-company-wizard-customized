import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  resolveHireAdapter,
  resolveHireConnection,
  resolvePresetAgentSettings,
  resolveRoleProvisioning,
} from './role-provisioning.js';

describe('resolveRoleProvisioning', () => {
  it('defaults to reporting to the CEO with no extra hints', () => {
    assert.deepEqual(resolveRoleProvisioning({ name: 'qa' }, 'ceo-1'), { reportsTo: 'ceo-1' });
    assert.deepEqual(resolveRoleProvisioning(null, 'ceo-1'), { reportsTo: 'ceo-1' });
  });

  it('honours an explicit no-manager hint, permissions and timeout', () => {
    const r = resolveRoleProvisioning(
      {
        provisioning: {
          reportsTo: null,
          permissions: { canCreateAgents: false, canCreateSkills: false },
          timeoutSec: 600,
        },
      },
      'ceo-1',
    );
    assert.deepEqual(r, {
      reportsTo: null,
      permissions: { canCreateAgents: false, canCreateSkills: false },
      timeoutSec: 600,
    });
  });

  it('ignores invalid hints (fail safe)', () => {
    const r = resolveRoleProvisioning(
      {
        provisioning: {
          reportsTo: 'someone',
          permissions: { canCreateAgents: 'no', isAdmin: true },
          timeoutSec: -5,
        },
      },
      'ceo-1',
    );
    assert.deepEqual(r, { reportsTo: 'ceo-1' });
    assert.deepEqual(resolveRoleProvisioning({ provisioning: { timeoutSec: 999999 } }, 'c'), {
      reportsTo: 'c',
    });
  });

  it('studio-navigator role template carries the verified safe defaults', async () => {
    const meta = JSON.parse(
      await readFile(
        new URL('../../templates/roles/studio-navigator/role.meta.json', import.meta.url),
        'utf8',
      ),
    );
    const r = resolveRoleProvisioning(meta, 'ceo-1');
    assert.equal(r.reportsTo, null);
    assert.deepEqual(r.permissions, { canCreateAgents: false, canCreateSkills: false });
    assert.equal(r.timeoutSec, 600);
    assert.equal(
      meta.adapter && Object.keys(meta.adapter).length,
      0,
      'no provider/model/effort pinned',
    );
  });
});

describe('preset agent settings', () => {
  const preset = {
    provisioning: {
      agents: {
        defaults: {
          connection: 'operator-default',
          timeoutSec: 600,
          permissions: { canCreateAgents: false, canCreateSkills: false },
        },
        roles: {
          qa: { timeoutSec: 900 },
          cto: { adapter: 'claude_local', model: 'claude-x' },
        },
      },
    },
  };
  const settings = (role) => resolvePresetAgentSettings(preset, role);

  it('leaves presets without the block unchanged', () => {
    for (const meta of [null, undefined, {}, { provisioning: { agents: [] } }]) {
      const none = resolvePresetAgentSettings(meta, 'qa');
      assert.deepEqual(resolveRoleProvisioning({ name: 'qa' }, 'c', none), { reportsTo: 'c' });
      const user = { type: 'codex_local', model: '', cwd: '' };
      assert.deepEqual(resolveHireAdapter(user, none, 'codex_local'), user);
      assert.equal(resolveHireConnection(none, 'codex_local'), undefined);
    }
  });

  it('merges team default, role hint and preset role, most specific last', () => {
    assert.equal(resolveRoleProvisioning({}, 'c', settings('cto')).timeoutSec, 600);
    assert.equal(resolveRoleProvisioning({}, 'c', settings('qa')).timeoutSec, 900);
    const hinted = { provisioning: { timeoutSec: 300, permissions: { canCreateSkills: true } } };
    assert.deepEqual(resolveRoleProvisioning(hinted, 'c', settings('cto')), {
      reportsTo: 'c',
      permissions: { canCreateAgents: false, canCreateSkills: true },
      timeoutSec: 300,
    });
    assert.equal(resolveRoleProvisioning(hinted, 'c', settings('qa')).timeoutSec, 900);
  });

  it('ignores invalid values and inherited property names', () => {
    const bad = {
      provisioning: { agents: { defaults: { timeoutSec: -1, permissions: 'x' }, roles: {} } },
    };
    assert.deepEqual(
      resolveRoleProvisioning({}, 'c', resolvePresetAgentSettings(bad, 'constructor')),
      {
        reportsTo: 'c',
      },
    );
    assert.deepEqual(resolvePresetAgentSettings(preset, 'constructor').own, {});
    assert.equal(resolveHireConnection(settings('qa'), 'constructor'), undefined);
  });

  it('applies the preset adapter only while the operator left the team setting untouched', () => {
    const pick = (user) => {
      const { type, model } = resolveHireAdapter(user, settings('cto'), 'codex_local');
      return { type, model };
    };
    const own = { type: 'claude_local', model: 'claude-x' };
    assert.deepEqual(pick({ type: 'codex_local', model: '', cwd: '' }), own);
    assert.deepEqual(pick({}), own);
    assert.deepEqual(pick(undefined), own);
    const chosen = { type: 'codex_local', model: 'gpt-y' };
    assert.deepEqual(pick(chosen), chosen);
    assert.deepEqual(pick({ type: 'gemini_local', model: '' }), {
      type: 'gemini_local',
      model: '',
    });
  });

  it('names the default account by provider and never a specific account', () => {
    assert.deepEqual(resolveHireConnection(settings('cto'), 'claude_local'), {
      provider: 'anthropic',
      method: 'subscription',
      mode: 'responsible_user',
    });
    assert.equal(resolveHireConnection(settings('qa'), 'codex_local').provider, 'openai');
    assert.equal(resolveHireConnection(settings('qa'), 'gemini_local'), undefined);
  });
});
