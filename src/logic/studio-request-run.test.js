import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runStudioRequest } from './studio-request-run.js';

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
      return [...issues.values()].filter((i) => i.description.includes(q));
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
    assert.equal(client.issues.size, 6);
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
    assert.equal(client.issues.size, 6);
    const discovery = client.calls.update.filter((u) => u.title === 'Discovery & definition');
    assert.equal(discovery.length, 1);
  });

  it('resubmitting a completed request changes nothing', async () => {
    const client = fakeClient({ agents: team() });
    await runStudioRequest(client, 'co', input);
    const updates = client.calls.update.length;
    const again = await runStudioRequest(client, 'co', input);
    assert.equal(again.error, undefined);
    assert.equal(client.issues.size, 6);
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
