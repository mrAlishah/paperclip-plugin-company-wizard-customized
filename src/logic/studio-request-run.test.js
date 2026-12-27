import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runStudioRequest, releaseStudioDelivery } from './studio-request-run.js';
import {
  buildDeliveryPlan,
  hasIndependentReviewStage,
  independentReviewPolicy,
} from './studio-request.js';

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
  agent('eng-1', 'engineer'),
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
  async function approvedRequest(mutate = () => {}, agents = team()) {
    const client = fakeClient({ agents });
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

  it('creates Delivery only after the operator approval is recorded, owned by the CEO', async () => {
    const { client, root } = await approvedRequest();
    assert.ok(![...client.issues.values()].some((i) => i.title === 'Delivery'));
    const result = await releaseStudioDelivery(client, 'co', {
      requestIdentifier: root.identifier,
    });
    assert.equal(result.error, undefined);
    const delivery = [...client.issues.values()].find((i) => i.title === 'Delivery');
    assert.equal(delivery.parentId, root.id);
    assert.equal(delivery.assigneeAgentId, 'ceo-1');
  });

  it('is idempotent once released', async () => {
    const { client, root } = await approvedRequest();
    await releaseStudioDelivery(client, 'co', { requestIdentifier: root.identifier });
    const again = await releaseStudioDelivery(client, 'co', { requestIdentifier: root.identifier });
    assert.equal(again.alreadyReleased, true);
    assert.equal([...client.issues.values()].filter((i) => i.title === 'Delivery').length, 1);
  });

  /** Make the nth call of a client method fail, before or after it took effect. */
  function failOnce(client, method, nth, { afterEffect }) {
    const real = client[method].bind(client);
    let n = 0;
    client[method] = async (...args) => {
      n += 1;
      if (n !== nth) return real(...args);
      if (afterEffect) await real(...args);
      throw new Error('network timeout');
    };
  }

  const withQa = () => [...team(), agent('qa-1', 'qa')];
  /** Delivery-phase issues as { title: { owner, blockedBy } }. */
  function graph(client) {
    const titleOf = (id) => client.issues.get(id).title;
    return Object.fromEntries(
      [...client.issues.values()]
        .filter((i) => /:(implementation|review|qa|delivery) -->/.test(i.description))
        .map((i) => [
          i.title,
          { owner: i.assigneeAgentId, blockedBy: i.blockedByIssueIds.map(titleOf) },
        ]),
    );
  }
  const fullGraph = {
    Implementation: { owner: 'eng-1', blockedBy: [] },
    'Code review': { owner: 'cr-1', blockedBy: ['Implementation'] },
    'QA verification': { owner: 'qa-1', blockedBy: ['Implementation'] },
    Delivery: { owner: 'ceo-1', blockedBy: ['Code review', 'QA verification'] },
  };

  it('creates the task graph and starts Implementation last', async () => {
    const { client, root } = await approvedRequest(undefined, withQa());
    const before = client.issues.size;
    const result = await releaseStudioDelivery(client, 'co', {
      requestIdentifier: root.identifier,
    });
    assert.equal(result.error, undefined);
    assert.deepEqual(graph(client), fullGraph);
    assert.ok([...client.issues.values()].slice(before).every((i) => i.parentId === root.id));
    assert.equal(client.calls.update.at(-1).title, 'Implementation');
  });

  it('lets Delivery wait for code review alone when the company has no QA role', async () => {
    const { client, root } = await approvedRequest();
    await releaseStudioDelivery(client, 'co', { requestIdentifier: root.identifier });
    assert.deepEqual(graph(client).Delivery.blockedBy, ['Code review']);
    assert.equal(graph(client)['QA verification'], undefined);
  });

  it('creates nothing when the Engineer is unavailable', async () => {
    const { client, root } = await approvedRequest(undefined, withQa());
    client.listAgents = async () =>
      withQa().map((a) => (a.id === 'eng-1' ? { ...a, status: 'paused' } : a));
    const before = client.issues.size;
    const result = await releaseStudioDelivery(client, 'co', {
      requestIdentifier: root.identifier,
    });
    assert.match(result.error, /Software Engineer.*status: paused/);
    assert.equal(client.issues.size, before);
  });

  for (const method of ['createIssue', 'getIssue', 'updateIssue'])
    for (const nth of [1, 2, 3, 4])
      for (const afterEffect of method === 'getIssue' ? [false] : [true, false])
        it(`resumes a release interrupted at ${method} #${nth} (${afterEffect ? 'after' : 'before'} it took effect)`, async () => {
          const { client, root } = await approvedRequest(undefined, withQa());
          failOnce(client, method, nth, { afterEffect });
          const release = () =>
            releaseStudioDelivery(client, 'co', { requestIdentifier: root.identifier });
          assert.match((await release()).error, /network timeout/);
          assert.equal((await release()).error, undefined);
          assert.deepEqual(graph(client), fullGraph);
          assert.equal(client.issues.size, 5 + 4, 'no duplicates');
        });

  const deliveryTasks = (client) =>
    [...client.issues.values()].filter((i) =>
      /:(implementation|review|qa|delivery) -->/.test(i.description),
    );

  it('completes a release that an earlier version left half done', async () => {
    const { client, root } = await approvedRequest(undefined, withQa());
    const twoStages = {
      stages: ['cr-1', 'qa-1'].map((agentId) => ({
        type: 'review',
        participants: [{ type: 'agent', agentId }],
      })),
    };
    await client.createIssue('co', {
      title: 'Delivery',
      description: '<!-- studio-request:req-release-0001:delivery -->\nold text',
      parentId: root.id,
      executionPolicy: twoStages,
    });
    const result = await releaseStudioDelivery(client, 'co', {
      requestIdentifier: root.identifier,
    });
    assert.equal(result.error, undefined);
    assert.deepEqual(graph(client), fullGraph);
    const delivery = deliveryTasks(client).find((i) => i.title === 'Delivery');
    assert.ok(hasIndependentReviewStage(delivery.executionPolicy, 'cr-1'));
    assert.doesNotMatch(delivery.description, /old text/);
  });

  for (const [change, first, second] of [
    [
      'the Code Reviewer was replaced',
      withQa(),
      withQa().map((a) => (a.id === 'cr-1' ? { ...a, id: 'cr-2' } : a)),
    ],
    ['a QA Engineer was hired', team(), withQa()],
  ])
    it(`resumes an interrupted release after ${change}`, async () => {
      const { client, root } = await approvedRequest(undefined, first);
      failOnce(client, 'updateIssue', 1, { afterEffect: false });
      const release = () =>
        releaseStudioDelivery(client, 'co', { requestIdentifier: root.identifier });
      assert.match((await release()).error, /network timeout/);
      client.listAgents = async () => second;
      assert.equal((await release()).error, undefined);
      const reviewer = second.find((a) => a.metadata.templateRole === 'code-reviewer').id;
      assert.deepEqual(graph(client), {
        ...fullGraph,
        'Code review': { owner: reviewer, blockedBy: ['Implementation'] },
      });
      const delivery = deliveryTasks(client).find((i) => i.title === 'Delivery');
      assert.ok(hasIndependentReviewStage(delivery.executionPolicy, reviewer));
    });

  it('starts over when the operator cancelled every task of an interrupted release', async () => {
    const { client, root } = await approvedRequest(undefined, withQa());
    failOnce(client, 'createIssue', 3, { afterEffect: false });
    const release = () =>
      releaseStudioDelivery(client, 'co', { requestIdentifier: root.identifier });
    await release();
    const old = deliveryTasks(client);
    for (const issue of old) issue.status = 'cancelled';
    for (const expected of ['released', 'alreadyReleased'])
      assert.equal((await release())[expected], true);
    const fresh = deliveryTasks(client).filter((i) => i.status !== 'cancelled');
    assert.equal(fresh.length, 4);
    assert.ok(fresh.every((i) => i.assigneeAgentId));
    assert.ok(old.every((i) => !i.assigneeAgentId));
  });

  it('starts nothing and names the task when only some were cancelled', async () => {
    const { client, root } = await approvedRequest(undefined, withQa());
    failOnce(client, 'updateIssue', 1, { afterEffect: false });
    const release = () =>
      releaseStudioDelivery(client, 'co', { requestIdentifier: root.identifier });
    await release();
    deliveryTasks(client).find((i) => i.title === 'Code review').status = 'cancelled';
    const result = await release();
    assert.match(result.error, /Code review.*cancelled/);
    assert.ok(deliveryTasks(client).every((i) => !i.assigneeAgentId));
  });

  it('adds the missing tasks when someone assigned Implementation by hand', async () => {
    const { client, root } = await approvedRequest(undefined, withQa());
    failOnce(client, 'createIssue', 2, { afterEffect: false });
    const release = () =>
      releaseStudioDelivery(client, 'co', { requestIdentifier: root.identifier });
    await release();
    deliveryTasks(client)[0].assigneeAgentId = 'eng-1';
    assert.equal((await release()).released, true);
    assert.deepEqual(graph(client), fullGraph);
    assert.equal((await release()).alreadyReleased, true);
  });

  it('leaves a Delivery released by an earlier version alone', async () => {
    const { client, root } = await approvedRequest(undefined, withQa());
    await client.createIssue('co', {
      title: 'Delivery',
      description: '<!-- studio-request:req-release-0001:delivery -->',
      parentId: root.id,
      assigneeAgentId: 'ceo-1',
    });
    const before = client.issues.size;
    const result = await releaseStudioDelivery(client, 'co', {
      requestIdentifier: root.identifier,
    });
    assert.equal(result.alreadyReleased, true);
    assert.equal(client.issues.size, before);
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

describe('delivery task texts', () => {
  const people = {
    requestKey: 'req-12345678',
    ceo: { id: 'ceo-1', name: 'CEO' },
    engineer: { id: 'eng-1', name: 'Software Engineer' },
    reviewer: { id: 'cr-1', name: 'Code Reviewer' },
    qa: { id: 'qa-1', name: 'QA Engineer' },
    cto: { id: 'cto-1', name: 'Chief Technology Officer' },
    productOwner: { id: 'po-1', name: 'Product Owner' },
  };
  const texts = (over = {}) =>
    Object.fromEntries(
      buildDeliveryPlan({ ...people, ...over }).map((spec) => [spec.key, spec.description]),
    );

  it('Implementation ends with a local commit and leaves the other tasks alone', () => {
    const { implementation } = texts();
    assert.match(implementation, /commit your work locally/i);
    assert.match(implementation, /commit hash/);
    assert.match(implementation, /Push .* only if the project has a remote/);
    assert.match(implementation, /Never change, close or reassign the Code review, QA/);
    assert.match(implementation, /Do not add review stages/);
    assert.match(implementation, /Chief Technology Officer \(agent cto-1\)/);
    assert.match(implementation, /Product Owner \(agent po-1\)/);
  });

  it('a verdict task reports PASS or FAIL and is closed by its owner only', () => {
    const { review, qa } = texts();
    for (const text of [review, qa]) {
      assert.match(text, /`VERDICT: PASS` or `VERDICT: FAIL`/);
      assert.match(text, /No commit is a FAIL/);
      assert.match(text, /Only you close this task/);
      assert.match(text, /Do not change the code/);
    }
    assert.match(review, /Do not merge/);
    for (const text of [review, qa]) {
      // Paperclip refuses a done report that lists a failed check, which would hide a FAIL.
      assert.match(text, /refuses a done report that lists a failed check/);
      assert.match(text, /the fix task in a rework round/);
    }
    assert.match(qa, /edge-case table/);
    assert.match(qa, /real browser, or DOM simulation/);
  });

  it('Delivery stays with the CEO, counts only verdicts by their owners and bounds rework', () => {
    const { delivery } = texts();
    assert.match(delivery, /never reassign it/i);
    assert.match(delivery, /written by Code Reviewer \(agent cr-1\)/);
    assert.match(delivery, /written by QA Engineer \(agent qa-1\)/);
    assert.match(delivery, /fix task for Software Engineer \(agent eng-1\)/);
    assert.match(delivery, /latest verdict/);
    assert.match(delivery, /At most 2 rework rounds/);
    assert.match(delivery, /ask the operator/);
    // "Stop" alone could be reported as done, which would close an undelivered request.
    for (const text of Object.values(texts({ cto: null, productOwner: null })))
      assert.doesNotMatch(text, /(once|comment|say so) and stop/);
  });

  it('gives the final reviewer the one request Paperclip accepts, and no other field', () => {
    const { delivery } = texts();
    assert.match(delivery, /PATCH \/api\/issues\/\{id\}/);
    assert.match(delivery, /\{"status":"done","comment":"/);
    assert.match(delivery, /no other field/);
    assert.match(delivery, /paperclip_finish/);
    assert.match(delivery, /paperclip_block/);
    for (const text of Object.values(texts()))
      assert.doesNotMatch(text, /expectedStatusVersion|two review stages/);
  });

  it('names nobody who is absent', () => {
    const { implementation, delivery } = texts({ qa: null, cto: null, productOwner: null });
    assert.match(implementation, /ask the operator/);
    assert.match(delivery, /no QA Engineer role \(not provisioned\)/);
    for (const text of [implementation, delivery])
      assert.doesNotMatch(text, /undefined|null|agent qa-1/);
  });

  it('marks every task so a repeated release finds it', () => {
    for (const [key, text] of Object.entries(texts()))
      assert.ok(text.startsWith(`<!-- studio-request:req-12345678:${key} -->`), key);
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
    assert.match(result.error, /independent review stage/);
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
    const [stage] = independentReviewPolicy('cr-1').stages;
    assert.equal(hasIndependentReviewStage({ stages: [stage, stage] }, 'cr-1'), false);
    assert.equal(hasIndependentReviewStage(null, 'cr-1'), false);
    assert.equal(hasIndependentReviewStage(independentReviewPolicy(''), ''), false);
  });
});

describe('proportional orchestration policy (Suite 0.9.4)', () => {
  const withQa = () => [...team(), agent('qa-1', 'qa')];
  const deliveryOf = async (agents) => {
    const client = fakeClient({ agents });
    await runStudioRequest(client, 'co', { ...input, requestKey: 'req-policy-0001' });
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
    const result = await releaseStudioDelivery(client, 'co', {
      requestIdentifier: root.identifier,
    });
    return {
      client,
      result,
      delivery: [...client.issues.values()].find((i) => i.title === 'Delivery'),
    };
  };

  // Paperclip's native Runner can only record approval of the final stage, so a
  // second stage would leave Delivery stuck (STUA-40).
  it('gives Delivery exactly one native review stage, even with a QA Engineer', async () => {
    const { result, delivery } = await deliveryOf(withQa());
    assert.equal(result.error, undefined);
    assert.deepEqual(
      delivery.executionPolicy.stages.map((s) => s.participants[0].agentId),
      ['cr-1'],
    );
    assert.equal(delivery.assigneeAgentId, 'ceo-1');
  });

  it('says so in the instructions when the company has no QA Engineer', async () => {
    const { delivery } = await deliveryOf(team());
    assert.match(delivery.description, /no QA Engineer role \(not provisioned\)/);
  });

  it('blocks Delivery release when the QA Engineer is provisioned but paused (never silently omitted)', async () => {
    const agents = withQa();
    agents.find((a) => a.id === 'qa-1').status = 'paused';
    const client = fakeClient({ agents: withQa() });
    await runStudioRequest(client, 'co', { ...input, requestKey: 'req-policy-0004' });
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
    client.listAgents = async () => agents;
    const result = await releaseStudioDelivery(client, 'co', {
      requestIdentifier: root.identifier,
    });
    assert.match(result.error, /QA Engineer is provisioned but not available/);
    assert.equal(
      [...client.issues.values()].some((i) => i.title === 'Delivery'),
      false,
    );
  });

  it('blocks a build request when the QA Engineer is provisioned but paused, but not other scopes', async () => {
    const agents = withQa();
    agents.find((a) => a.id === 'qa-1').status = 'paused';
    const blocked = await runStudioRequest(fakeClient({ agents }), 'co', {
      ...input,
      requestKey: 'req-policy-0005',
    });
    assert.match(blocked.error, /QA is mandatory for a build/);
    const ok = await runStudioRequest(fakeClient({ agents }), 'co', {
      ...input,
      deliveryScope: 'discovery',
      requestKey: 'req-policy-0006',
    });
    assert.equal(ok.error, undefined);
  });

  it('discovery delegates to present specialists and warns about unavailable ones', async () => {
    const agents = withQa();
    agents.find((a) => a.id === 'cto-1').status = 'paused';
    const client = fakeClient({ agents });
    await runStudioRequest(client, 'co', {
      ...input,
      workflow: 'new_idea',
      requestKey: 'req-policy-0002',
    });
    const discovery = [...client.issues.values()].find((i) => i.title === 'Discovery & definition');
    assert.match(
      discovery.description,
      /Delegate product definition and acceptance criteria to the Product Owner/,
    );
    assert.match(discovery.description, /not available \(paused or not approved\): cto/);
  });

  for (const [workflow, paused, warned] of [
    ['existing_repo', 'product-owner', false],
    ['existing_source', 'product-owner', false],
    ['new_idea', 'product-owner', true],
    ['existing_repo', 'cto', true],
  ])
    it(`${warned ? 'warns' : 'stays silent'} about a paused ${paused} for ${workflow}`, async () => {
      const client = fakeClient({
        agents: withQa().map((a) => (a.role === paused ? { ...a, status: 'paused' } : a)),
      });
      const result = await runStudioRequest(client, 'co', {
        ...input,
        workflow,
        projectId: 'project-1',
        requestKey: 'req-policy-0007',
      });
      assert.equal(result.error, undefined);
      const discovery = [...client.issues.values()].find((i) => i.title.startsWith('Discovery'));
      assert.equal(discovery.description.includes(`not approved): ${paused}`), warned);
    });

  it('lets a trivially small repository change continue without a paused CTO', async () => {
    const client = fakeClient({
      agents: withQa().map((a) => (a.role === 'cto' ? { ...a, status: 'paused' } : a)),
    });
    await runStudioRequest(client, 'co', {
      ...input,
      workflow: 'existing_repo',
      projectId: 'project-1',
      requestKey: 'req-policy-0008',
    });
    const discovery = [...client.issues.values()].find((i) => i.title.startsWith('Discovery'));
    assert.match(discovery.description, /If the change is trivially small, continue without it/);
  });

  it('preserves the human approval gates (operator-only approval stages)', async () => {
    const client = fakeClient({ agents: withQa() });
    await runStudioRequest(client, 'co', {
      ...input,
      workflow: 'new_idea',
      requestKey: 'req-policy-0003',
    });
    for (const title of ['Gate 1', 'Gate 2']) {
      const gate = [...client.issues.values()].find((i) => i.title.startsWith(title));
      assert.equal(gate.executionPolicy.stages[0].type, 'approval');
      assert.equal(gate.executionPolicy.stages[0].participants[0].type, 'user');
    }
  });
});
