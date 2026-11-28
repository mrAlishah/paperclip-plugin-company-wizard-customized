import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runStudioRequest, releaseStudioDelivery } from './studio-request-run.js';
import { hasIndependentReviewStage, independentReviewPolicy } from './studio-request.js';

const input = {
  title: 'Habit tracker',
  brief: 'A tiny habit tracker',
  workflow: 'new_idea',
  depth: 'lean',
  requestKey: 'req-abcdef12',
};

/** In-memory stand-in for the Paperclip API semantics the runner relies on. */
function fakeClient({ agents, dropPolicies = false, failDocument = false, loseResponseOn } = {}) {
  const issues = new Map();
  const docs = new Map();
  const calls = { create: 0, update: [], put: 0 };
  const client = {
    boardUserId: 'user-1',
    issues,
    calls,
    async listAgents() {
      return agents;
    },
    async listIssues(_company, { q }) {
      return [...issues.values()].filter((i) => i.description.includes(q) || i.identifier === q);
    },
    async createIssue(companyId, body) {
      calls.create += 1;
      const id = `issue-${issues.size + 1}`;
      issues.set(id, {
        id,
        companyId,
        identifier: `PAP-${issues.size + 1}`,
        title: body.title,
        description: body.description,
        parentId: body.parentId ?? null,
        blockedByIssueIds: body.blockedByIssueIds ?? [],
        executionPolicy: dropPolicies ? null : (body.executionPolicy ?? null),
        assigneeAgentId: body.assigneeAgentId ?? null,
      });
      if (loseResponseOn === body.title) {
        loseResponseOn = undefined;
        throw new Error('network timeout');
      }
      return { id };
    },
    async getIssue(id) {
      return issues.get(id);
    },
    async updateIssue(id, patch) {
      calls.update.push({ id, title: issues.get(id).title, ...patch });
      Object.assign(issues.get(id), patch);
      return issues.get(id);
    },
    async getIssueDocument(id, key) {
      const doc = docs.get(`${id}:${key}`);
      if (!doc) throw new Error('404');
      return doc;
    },
    async putIssueDocument(id, key, doc) {
      calls.put += 1;
      if (failDocument) throw new Error('document write failed');
      docs.set(`${id}:${key}`, { ...doc, latestRevisionId: 'r1' });
    },
  };
  return client;
}

const agent = (id, role, status = 'idle', templateRole = role) => ({
  id,
  role,
  status,
  metadata: { templateRole },
});
const team = () => [
  agent('ceo-1', 'ceo'),
  agent('po-1', 'product-owner'),
  agent('cto-1', 'cto'),
  agent('cr-1', 'code-reviewer'),
];

describe('runStudioRequest', () => {
  it('creates the verified tree and releases Discovery last', async () => {
    const client = fakeClient({ agents: team() });
    const result = await runStudioRequest(client, 'co', input, { templateVersion: '0.2.0' });
    assert.equal(result.error, undefined);
    assert.equal(result.released, true);
    assert.equal(client.issues.size, 5);
    assert.equal(client.calls.update.at(-1).title, 'Discovery & definition');
    assert.ok(client.calls.update.every((u) => u.assigneeAgentId));
    assert.ok([...client.issues.values()].every((i) => i.companyId === 'co'));
  });

  it('fails without starting anything when a gate lost its approval stage', async () => {
    const client = fakeClient({ agents: team(), dropPolicies: true });
    const result = await runStudioRequest(client, 'co', input);
    assert.match(result.error, /approval stage for the operator is missing/);
    assert.equal(client.calls.update.length, 0);
    assert.ok(result.createdIssueIds.length > 0);
  });

  it('fails without starting anything when the request document cannot be written', async () => {
    const client = fakeClient({ agents: team(), failDocument: true });
    const result = await runStudioRequest(client, 'co', input);
    assert.match(result.error, /Nothing further was started/);
    assert.equal(client.calls.update.length, 0);
  });

  it('refuses when the CEO is not invokable and creates nothing', async () => {
    const client = fakeClient({ agents: [agent('ceo-1', 'ceo', 'pending_approval')] });
    const result = await runStudioRequest(client, 'co', input);
    assert.match(result.error, /CEO is not ready/);
    assert.equal(client.calls.create, 0);
  });

  it('recovers from a lost response without duplicating the tree or double-starting', async () => {
    const client = fakeClient({ agents: team(), loseResponseOn: 'Gate 2 — Build authorization' });
    const first = await runStudioRequest(client, 'co', input);
    assert.match(first.error, /network timeout/);
    assert.equal(client.calls.update.length, 0);
    const second = await runStudioRequest(client, 'co', input);
    assert.equal(second.error, undefined);
    assert.equal(client.issues.size, 5);
    const discovery = client.calls.update.filter((u) => u.title === 'Discovery & definition');
    assert.equal(discovery.length, 1);
  });

  it('resubmitting a completed request changes nothing', async () => {
    const client = fakeClient({ agents: team() });
    await runStudioRequest(client, 'co', input);
    const updates = client.calls.update.length;
    const again = await runStudioRequest(client, 'co', input);
    assert.equal(again.error, undefined);
    assert.equal(client.issues.size, 5);
    assert.equal(client.calls.update.length, updates);
    assert.equal(again.createdIssueIds.length, 0);
  });

  it('never takes over an issue someone else already owns', async () => {
    const client = fakeClient({ agents: team() });
    await runStudioRequest(client, 'co', input);
    const discovery = [...client.issues.values()].find((i) => i.title === 'Discovery & definition');
    discovery.assigneeAgentId = 'someone-else';
    const updates = client.calls.update.length;
    const again = await runStudioRequest(client, 'co', input);
    assert.equal(client.calls.update.length, updates);
    assert.match(again.warnings.join(' '), /already assigned/);
  });

  it('returns validation errors from the plan builder', async () => {
    const client = fakeClient({ agents: team() });
    const result = await runStudioRequest(client, 'co', { ...input, gate1Mode: 'auto' });
    assert.match(result.error, /restricted/);
    assert.equal(client.calls.create, 0);
  });
});

describe('releaseStudioDelivery', () => {
  async function approvedRequest(mutate = () => {}) {
    const client = fakeClient({ agents: team() });
    await runStudioRequest(client, 'co', { ...input, requestKey: 'req-release-0001' });
    const all = [...client.issues.values()];
    const root = all.find((i) => i.title.startsWith('Request:'));
    const gate2 = all.find((i) => i.title.startsWith('Gate 2'));
    const stage = gate2.executionPolicy.stages[0];
    Object.assign(gate2, {
      status: 'done',
      executionState: {
        status: 'completed',
        lastDecisionOutcome: 'approved',
        completedStageIds: [stage.id ?? 'stage-1'],
      },
    });
    stage.id = stage.id ?? 'stage-1';
    mutate({ gate2, stage, client });
    return { client, root };
  }

  it('creates Delivery only after the operator approval is recorded, then assigns the CEO', async () => {
    const { client, root } = await approvedRequest();
    assert.ok(![...client.issues.values()].some((i) => i.title === 'Delivery'));
    const result = await releaseStudioDelivery(client, 'co', {
      requestIdentifier: root.identifier,
    });
    assert.equal(result.error, undefined);
    const delivery = [...client.issues.values()].find((i) => i.title === 'Delivery');
    assert.equal(delivery.parentId, root.id);
    assert.equal(client.calls.update.at(-1).assigneeAgentId, 'ceo-1');
  });

  it('is idempotent once released', async () => {
    const { client, root } = await approvedRequest();
    await releaseStudioDelivery(client, 'co', { requestIdentifier: root.identifier });
    const again = await releaseStudioDelivery(client, 'co', { requestIdentifier: root.identifier });
    assert.equal(again.alreadyReleased, true);
    assert.equal([...client.issues.values()].filter((i) => i.title === 'Delivery').length, 1);
  });

  it('refuses while Gate 2 has no recorded approval', async () => {
    const { client, root } = await approvedRequest(({ gate2 }) => {
      gate2.status = 'in_review';
      gate2.executionState = { status: 'pending' };
    });
    const result = await releaseStudioDelivery(client, 'co', {
      requestIdentifier: root.identifier,
    });
    assert.match(result.error, /no recorded approval by the operator/);
    assert.ok(![...client.issues.values()].some((i) => i.title === 'Delivery'));
  });

  it('refuses when an agent stripped the approval policy and closed the gate', async () => {
    const { client, root } = await approvedRequest(({ gate2 }) => {
      gate2.executionPolicy = null;
      gate2.executionState = null;
    });
    const result = await releaseStudioDelivery(client, 'co', {
      requestIdentifier: root.identifier,
    });
    assert.match(result.error, /no recorded approval by the operator/);
  });

  it('refuses when the approval stage names someone other than the recorded operator', async () => {
    const { client, root } = await approvedRequest(({ stage }) => {
      stage.participants = [{ type: 'agent', agentId: 'ceo-1' }];
    });
    const result = await releaseStudioDelivery(client, 'co', {
      requestIdentifier: root.identifier,
    });
    assert.match(result.error, /no recorded approval by the operator/);
  });

  it('refuses unknown identifiers and non-build requests', async () => {
    const { client } = await approvedRequest();
    assert.match(
      (await releaseStudioDelivery(client, 'co', { requestIdentifier: 'NOPE-1' })).error,
      /not a Studio request/,
    );
    assert.match((await releaseStudioDelivery(client, 'co', {})).error, /identifier/);
  });
});

import { deliveryDescription } from './studio-request-run.js';
describe('deliveryDescription', () => {
  it('names the independent reviewer and states the hand-off rules', () => {
    const text = deliveryDescription('req-12345678', { id: 'agent-9', name: 'Code Reviewer' });
    assert.match(text, /studio-request:req-12345678:delivery/);
    assert.match(text, /Code Reviewer \(agent agent-9\)/);
    assert.match(text, /never to the author/);
    assert.match(text, /host does not enforce/);
    assert.match(text, /real browser, or DOM simulation/);
  });
  it('falls back to the role name when no reviewer id is known', () => {
    assert.match(deliveryDescription('req-12345678', null), /the Code Reviewer\./);
  });
});

describe('Delivery independent review stage (native)', () => {
  async function released(wrap) {
    const client = fakeClient({ agents: team() });
    await runStudioRequest(client, 'co', { ...input, requestKey: 'req-review-0001' });
    const all = [...client.issues.values()];
    const root = all.find((i) => i.title.startsWith('Request:'));
    const gate2 = all.find((i) => i.title.startsWith('Gate 2'));
    const stage = gate2.executionPolicy.stages[0];
    stage.id = stage.id ?? 'stage-1';
    Object.assign(gate2, {
      status: 'done',
      executionState: {
        status: 'completed',
        lastDecisionOutcome: 'approved',
        completedStageIds: [stage.id],
      },
    });
    wrap?.(client);
    const result = await releaseStudioDelivery(client, 'co', {
      requestIdentifier: root.identifier,
    });
    return { client, result };
  }

  it('creates Delivery with a review stage whose only participant is the Code Reviewer', async () => {
    const { client, result } = await released();
    assert.equal(result.error, undefined);
    const delivery = [...client.issues.values()].find((i) => i.title === 'Delivery');
    assert.equal(hasIndependentReviewStage(delivery.executionPolicy, 'cr-1'), true);
    assert.notEqual(delivery.assigneeAgentId, 'cr-1', 'executor is the CEO, never the reviewer');
    assert.equal(delivery.assigneeAgentId, 'ceo-1');
  });

  it('starts nothing when the host did not persist the review stage', async () => {
    const { client, result } = await released((c) => {
      const create = c.createIssue.bind(c);
      c.createIssue = (company, body) =>
        create(company, body.title === 'Delivery' ? { ...body, executionPolicy: undefined } : body);
    });
    assert.match(result.error, /independent review stage could not be verified/);
    const delivery = [...client.issues.values()].find((i) => i.title === 'Delivery');
    assert.equal(delivery.assigneeAgentId, null, 'no assignee, nothing started');
  });

  it('policy helpers reject look-alikes', () => {
    assert.equal(hasIndependentReviewStage(independentReviewPolicy('cr-1'), 'cr-1'), true);
    assert.equal(hasIndependentReviewStage(independentReviewPolicy('cr-1'), 'other'), false);
    assert.equal(
      hasIndependentReviewStage(
        { stages: [{ type: 'approval', participants: [{ type: 'agent', agentId: 'cr-1' }] }] },
        'cr-1',
      ),
      false,
    );
    assert.equal(
      hasIndependentReviewStage(
        {
          stages: [
            {
              type: 'review',
              participants: [
                { type: 'agent', agentId: 'cr-1' },
                { type: 'agent', agentId: 'ceo-1' },
              ],
            },
          ],
        },
        'cr-1',
      ),
      false,
    );
    assert.equal(hasIndependentReviewStage(null, 'cr-1'), false);
    assert.equal(hasIndependentReviewStage(independentReviewPolicy(''), ''), false);
  });
});
