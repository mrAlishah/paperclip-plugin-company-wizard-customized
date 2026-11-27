import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildStudioRequestPlan, studioIssueMarker } from './studio-request.js';

const team = {
  ceoAgentId: 'ceo-1',
  boardUserId: 'user-1',
  roleAgentIds: { 'product-owner': 'po-1', cto: 'cto-1', 'code-reviewer': 'cr-1' },
};
const base = {
  title: 'Habit tracker',
  brief: 'A tiny habit tracker',
  workflow: 'new_idea',
  depth: 'standard',
  requestKey: 'req-abcdef12',
};
const keys = (plan) => plan.issues.map((i) => i.key);
const by = (plan, k) => plan.issues.find((i) => i.key === k);

describe('buildStudioRequestPlan', () => {
  it('new_idea build creates the full gated tree in dependency order', () => {
    const plan = buildStudioRequestPlan(base, team);
    assert.deepEqual(keys(plan), [
      'request',
      'discovery',
      'gate1',
      'prototype',
      'gate2',
      'delivery',
    ]);
    assert.deepEqual(by(plan, 'gate1').blockedByKeys, ['discovery']);
    assert.deepEqual(by(plan, 'prototype').blockedByKeys, ['gate1']);
    assert.deepEqual(by(plan, 'gate2').blockedByKeys, ['prototype']);
    assert.deepEqual(by(plan, 'delivery').blockedByKeys, ['gate2']);
    for (const g of ['gate1', 'gate2']) {
      const stage = by(plan, g).executionPolicy.stages[0];
      assert.equal(stage.type, 'approval');
      assert.deepEqual(stage.participants, [{ type: 'user', userId: 'user-1' }]);
      assert.deepEqual(by(plan, g).expectedApproval, { type: 'user', id: 'user-1' });
    }
    assert.equal(by(plan, 'request').assigneeAgentId, null);
    assert.equal(by(plan, 'gate1').assigneeAgentId, 'po-1');
    assert.equal(by(plan, 'gate2').assigneeAgentId, 'cto-1');
  });

  it('every parent and blocker precedes its dependents', () => {
    const plan = buildStudioRequestPlan(base, team);
    const seen = new Set();
    for (const issue of plan.issues) {
      if (issue.parentKey) assert.ok(seen.has(issue.parentKey));
      for (const b of issue.blockedByKeys) assert.ok(seen.has(b));
      seen.add(issue.key);
    }
  });

  it('existing_repo defaults to no gate 1 and requires a project', () => {
    assert.match(
      buildStudioRequestPlan({ ...base, workflow: 'existing_repo' }, team).error,
      /select a project/,
    );
    const plan = buildStudioRequestPlan(
      { ...base, workflow: 'existing_repo', projectId: 'p-1' },
      team,
    );
    assert.deepEqual(keys(plan), ['request', 'discovery', 'gate2', 'delivery']);
    assert.deepEqual(by(plan, 'gate2').blockedByKeys, ['discovery']);
    assert.ok(plan.issues.every((i) => i.projectId === 'p-1'));
  });

  it('discovery scope creates only request and discovery', () => {
    assert.deepEqual(keys(buildStudioRequestPlan({ ...base, deliveryScope: 'discovery' }, team)), [
      'request',
      'discovery',
    ]);
  });

  it('prototype scope stops before gate 2', () => {
    assert.deepEqual(keys(buildStudioRequestPlan({ ...base, deliveryScope: 'prototype' }, team)), [
      'request',
      'discovery',
      'gate1',
      'prototype',
    ]);
  });

  it('prototype scope without gate 1 is rejected instead of silently shrinking', () => {
    assert.match(
      buildStudioRequestPlan(
        { ...base, workflow: 'existing_source', projectId: 'p', deliveryScope: 'prototype' },
        team,
      ).error,
      /needs Gate 1/,
    );
  });

  it('restricts delegated and auto gates', () => {
    for (const mode of ['delegated', 'auto']) {
      assert.match(buildStudioRequestPlan({ ...base, gate1Mode: mode }, team).error, /restricted/);
      assert.match(buildStudioRequestPlan({ ...base, gate2Mode: mode }, team).error, /restricted/);
    }
  });

  it('requires an eligible code reviewer for a build only', () => {
    const noReviewer = { ...team, roleAgentIds: { cto: 'cto-1' } };
    assert.match(buildStudioRequestPlan(base, noReviewer).error, /Code Reviewer/);
    assert.ok(buildStudioRequestPlan({ ...base, deliveryScope: 'discovery' }, noReviewer).issues);
  });

  it('falls back to the CEO as brief owner when a role is not eligible', () => {
    const plan = buildStudioRequestPlan(base, {
      ...team,
      roleAgentIds: { 'code-reviewer': 'cr-1' },
    });
    assert.equal(by(plan, 'gate1').assigneeAgentId, 'ceo-1');
    assert.equal(by(plan, 'gate2').assigneeAgentId, 'ceo-1');
  });

  it('requires a board user and a CEO', () => {
    assert.match(buildStudioRequestPlan(base, { ...team, boardUserId: '' }).error, /board user/);
    assert.match(buildStudioRequestPlan(base, { ...team, ceoAgentId: '' }).error, /CEO/);
  });

  it('records selections and a stable marker on every issue', () => {
    const plan = buildStudioRequestPlan(base, team);
    assert.match(plan.document.body, /depth: standard/);
    assert.match(plan.document.body, /gate2Mode: human/);
    for (const issue of plan.issues)
      assert.ok(issue.description.startsWith(studioIssueMarker('req-abcdef12', issue.key)));
  });

  it('rejects invalid input', () => {
    assert.ok(buildStudioRequestPlan({ ...base, title: '  ' }, team).error);
    assert.ok(buildStudioRequestPlan({ ...base, workflow: 'x' }, team).error);
    assert.ok(buildStudioRequestPlan({ ...base, depth: 'x' }, team).error);
    assert.ok(buildStudioRequestPlan({ ...base, deliveryScope: 'x' }, team).error);
    assert.ok(buildStudioRequestPlan({ ...base, requestKey: 'short' }, team).error);
  });
});
