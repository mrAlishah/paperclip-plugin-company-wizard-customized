import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolveRoleProvisioning } from './role-provisioning.js';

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
