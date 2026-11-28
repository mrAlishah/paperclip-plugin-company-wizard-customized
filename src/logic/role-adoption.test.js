import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolveRoleAgent } from './role-adoption.js';

const nav = {
  title: 'Studio Navigator',
  paperclipRole: 'general',
  provisioning: { manualAdoption: true },
};
const qa = { title: 'QA Engineer', paperclipRole: 'qa' };
const agent = (id, extra = {}) => ({
  id,
  name: 'Studio Navigator',
  title: 'Studio Navigator',
  role: 'general',
  status: 'idle',
  metadata: {},
  ...extra,
});
const run = (agents, extra = {}, template = nav, roleName = 'studio-navigator') =>
  resolveRoleAgent({ roleName, roleTemplate: template, agents, ...extra });

describe('resolveRoleAgent: Studio Navigator identity', () => {
  it('fresh company: creates the Navigator', () => {
    assert.deepEqual(run([]), { action: 'create' });
    assert.deepEqual(run(undefined), { action: 'create' });
  });

  it('existing managed Navigator (templateRole marker): reuses it, never hires a second', () => {
    const managed = agent('a1', { metadata: { templateRole: 'studio-navigator' } });
    assert.deepEqual(run([managed]), { action: 'reuse', agent: managed });
    assert.equal(run([managed, agent('x', { name: 'Other', title: 'Other' })]).action, 'reuse');
  });

  it('repeated provisioning converges: after adoption the marker makes later runs reuse', () => {
    const manual = agent('m1');
    const first = run([manual], { adoptAgentId: 'm1' });
    assert.equal(first.action, 'adopt');
    const tagged = { ...manual, metadata: { templateRole: 'studio-navigator' } };
    assert.equal(run([tagged]).action, 'reuse');
    assert.equal(run([tagged], { adoptAgentId: 'm1' }).action, 'reuse');
  });

  it('manually created Navigator: not adopted by name alone, no duplicate hired', () => {
    const r = run([agent('m1')]);
    assert.equal(r.action, 'skip');
    assert.equal(r.reason, 'unmarked_candidate');
    assert.deepEqual(r.candidates, ['m1']);
    assert.match(r.warning, /name alone is not proof/);
    assert.match(r.warning, /adoptAgents/);
  });

  it('explicit adoption of a manual Navigator succeeds and keeps the agent identity', () => {
    const manual = agent('m1', { name: 'My assistant', title: 'Helper' });
    const r = run([manual], { adoptAgentId: 'm1' });
    assert.equal(r.action, 'adopt');
    assert.equal(r.agent.id, 'm1');
  });

  it('refuses unsafe adoption targets without changing anything', () => {
    assert.equal(run([agent('m1')], { adoptAgentId: 'nope' }).reason, 'adopt_target_missing');
    assert.equal(
      run([agent('m1', { status: 'terminated' })], { adoptAgentId: 'm1' }).reason,
      'adopt_target_missing',
    );
    assert.equal(
      run([agent('e1', { metadata: { templateRole: 'engineer' }, role: 'engineer' })], {
        adoptAgentId: 'e1',
      }).reason,
      'adopt_target_owned',
    );
    assert.equal(
      run([agent('r1', { role: 'engineer' })], { adoptAgentId: 'r1' }).reason,
      'adopt_target_role_mismatch',
    );
  });

  it('ambiguous identity: several marked or several unmarked candidates are skipped, listed, untouched', () => {
    const marked = ['m1', 'm2'].map((id) =>
      agent(id, { metadata: { templateRole: 'studio-navigator' } }),
    );
    const a = run(marked);
    assert.equal(a.action, 'skip');
    assert.equal(a.reason, 'ambiguous_managed');
    assert.deepEqual(a.candidates, ['m1', 'm2']);
    const b = run([agent('u1'), agent('u2', { name: 'studio navigator', title: 'x' })]);
    assert.equal(b.action, 'skip');
    assert.equal(b.reason, 'ambiguous_candidates');
    assert.deepEqual(b.candidates, ['u1', 'u2']);
  });

  it('does not treat unrelated agents as candidates', () => {
    assert.deepEqual(run([agent('o1', { name: 'Navigator Bot', title: 'Navigator Bot' })]), {
      action: 'create',
    });
    assert.deepEqual(
      run([agent('o2', { role: 'engineer' })]),
      { action: 'create' },
      'same name, different role',
    );
    assert.deepEqual(run([agent('o3', { status: 'terminated' })]), { action: 'create' });
  });

  it('keeps the previous behaviour for roles that do not opt in', () => {
    const lookalike = agent('q1', { name: 'QA Engineer', title: 'QA Engineer', role: 'qa' });
    assert.deepEqual(run([lookalike], {}, qa, 'qa'), { action: 'create' });
    assert.equal(
      run([lookalike], { adoptAgentId: 'q1' }, qa, 'qa').reason,
      'adoption_not_supported',
    );
    const marked = agent('q2', { role: 'qa', metadata: { templateRole: 'qa' } });
    assert.equal(run([marked], {}, qa, 'qa').action, 'reuse');
  });

  it('the shipped Navigator template opts in and stays optional', async () => {
    const meta = JSON.parse(
      await readFile(
        new URL('../../templates/roles/studio-navigator/role.meta.json', import.meta.url),
        'utf8',
      ),
    );
    assert.equal(meta.provisioning.manualAdoption, true);
    const preset = JSON.parse(
      await readFile(
        new URL('../../templates/presets/studio/preset.meta.json', import.meta.url),
        'utf8',
      ),
    );
    assert.ok(preset.roles.includes('studio-navigator'));
    const quality = JSON.parse(
      await readFile(
        new URL('../../templates/presets/quality/preset.meta.json', import.meta.url),
        'utf8',
      ),
    ).roles;
    assert.ok(!quality.includes('studio-navigator'), 'other presets do not include it');
  });
});
