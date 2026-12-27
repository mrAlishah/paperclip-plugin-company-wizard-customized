export const STUDIO_REQUEST_DOCUMENT_KEY = 'studio-request';
export const WORKFLOWS = ['new_idea', 'existing_repo', 'existing_source'];
export const DEPTHS = ['lean', 'standard', 'comprehensive'];
export const DELIVERY_SCOPES = ['discovery', 'prototype', 'build'];
export const GATE_MODES = ['human', 'delegated', 'auto'];

const REQUEST_KEY = /^[a-z0-9][a-z0-9-]{7,63}$/;

/** Marker embedded in each issue description so a retry can find what already exists. */
export function studioIssueMarker(requestKey, issueKey) {
  return `<!-- studio-request:${requestKey}:${issueKey} -->`;
}

const oneOf = (value, list) => typeof value === 'string' && list.includes(value);

const humanGate = (boardUserId) => ({
  mode: 'normal',
  commentRequired: true,
  stages: [{ type: 'approval', participants: [{ type: 'user', userId: boardUserId }] }],
});

/**
 * Native independent code review on the Delivery issue: Paperclip routes the
 * issue to a participant other than its executor before it can complete (the host
 * excludes the executor from participant selection). Covers Delivery completion
 * only; child issues created later by agents are not covered.
 *
 * Exactly one stage: an agent on Paperclip's native Runner can record approval of
 * the final stage only (409 native_run_status_reported_by_finish on any other,
 * paperclipai/paperclip issue 22494), so a second stage leaves Delivery stuck.
 */
export const independentReviewPolicy = (reviewerAgentId) => ({
  mode: 'normal',
  commentRequired: true,
  stages: [{ type: 'review', participants: [{ type: 'agent', agentId: reviewerAgentId }] }],
});

/** True when the persisted policy is one review stage whose only participant is the reviewer. */
export function hasIndependentReviewStage(policy, reviewerAgentId) {
  const stages = policy?.stages;
  const participants = stages?.[0]?.participants;
  return (
    Boolean(reviewerAgentId) &&
    stages?.length === 1 &&
    stages[0].type === 'review' &&
    participants?.length === 1 &&
    participants[0].type === 'agent' &&
    participants[0].agentId === reviewerAgentId
  );
}

/**
 * Pure: turn an operator request into an ordered issue plan.
 * Every parent and every blocker precedes its dependents.
 * Assignees are listed but must only be applied after the whole tree is verified.
 */
export function buildStudioRequestPlan(input, team) {
  const i = input || {};
  const title = typeof i.title === 'string' ? i.title.trim() : '';
  if (!title || title.length > 200)
    return { error: 'A request title of 1-200 characters is required.' };
  const brief = typeof i.brief === 'string' ? i.brief.trim() : '';
  if (brief.length > 8000) return { error: 'The brief must be at most 8000 characters.' };
  if (!oneOf(i.workflow, WORKFLOWS))
    return { error: `workflow must be one of ${WORKFLOWS.join(', ')}.` };
  if (!oneOf(i.depth, DEPTHS)) return { error: `depth must be one of ${DEPTHS.join(', ')}.` };
  const deliveryScope = i.deliveryScope ?? 'build';
  if (!oneOf(deliveryScope, DELIVERY_SCOPES))
    return { error: `deliveryScope must be one of ${DELIVERY_SCOPES.join(', ')}.` };
  if (typeof i.requestKey !== 'string' || !REQUEST_KEY.test(i.requestKey))
    return { error: 'requestKey must be 8-64 lowercase letters, digits or dashes.' };

  const gate1Mode = i.gate1Mode ?? 'human';
  const gate2Mode = i.gate2Mode ?? 'human';
  for (const [name, mode] of [
    ['gate1Mode', gate1Mode],
    ['gate2Mode', gate2Mode],
  ]) {
    if (!oneOf(mode, GATE_MODES))
      return { error: `${name} must be one of ${GATE_MODES.join(', ')}.` };
    if (mode !== 'human')
      return {
        error: `${name} "${mode}" is restricted: no operator-approved authority matrix is installed. Use "human".`,
      };
  }

  const gate1Applies = i.gate1Applies ?? i.workflow === 'new_idea';
  if (deliveryScope === 'prototype' && !gate1Applies)
    return {
      error:
        'A prototype-only request needs Gate 1: prototype work is released by the product-direction gate. Enable Gate 1 or choose discovery or build scope.',
    };
  const projectId =
    typeof i.projectId === 'string' && i.projectId.trim() ? i.projectId.trim() : null;
  if (i.workflow !== 'new_idea' && !projectId)
    return { error: 'Existing-repository and existing-source requests must select a project.' };

  const t = team || {};
  if (!t.ceoAgentId) return { error: 'The company has no eligible CEO.' };
  if (!t.boardUserId)
    return { error: 'No authenticated board user is available to approve gates.' };
  const roles = t.roleAgentIds || {};
  if (deliveryScope === 'build' && !roles['code-reviewer'])
    return {
      error:
        'A build needs an eligible non-author Code Reviewer. Approve or hire one before submitting a build request.',
    };

  const ceo = t.ceoAgentId;
  const key = i.requestKey;
  const describe = (issueKey, text) => `${studioIssueMarker(key, issueKey)}\n\n${text}`;
  const approval = { type: 'user', id: t.boardUserId };
  const issues = [];
  const add = (spec) =>
    issues.push({
      parentKey: spec.key === 'request' ? null : 'request',
      assigneeAgentId: null,
      blockedByKeys: [],
      executionPolicy: null,
      expectedApproval: null,
      projectId: projectId,
      ...spec,
    });

  add({
    key: 'request',
    title: `Request: ${title}`,
    description: describe(
      'request',
      `${brief || '(no brief provided)'}\n\nWorkflow: ${i.workflow} · Depth: ${i.depth} · Scope: ${deliveryScope}. Selections are recorded in the \`${STUDIO_REQUEST_DOCUMENT_KEY}\` document.`,
    ),
  });
  const delegation = [];
  if (i.workflow === 'new_idea' && roles['product-owner'])
    delegation.push('Delegate product definition and acceptance criteria to the Product Owner.');
  if (roles.cto)
    delegation.push(
      i.workflow === 'existing_repo'
        ? 'Delegate the technical assessment to the CTO unless the change is trivially small.'
        : 'Delegate the technical assessment and plan to the CTO.',
    );
  // Warn only about roles this workflow uses: a warning about any other paused role
  // made the CEO stop and wait for someone it did not need.
  const needed = ['cto', ...(i.workflow === 'new_idea' ? ['product-owner'] : [])];
  const missing = (t.unavailableRoles || []).filter((r) => needed.includes(r));
  if (missing.length)
    delegation.push(
      `This request needs roles that exist but are not available (paused or not approved): ${missing.join(', ')}. ${
        i.workflow === 'existing_repo'
          ? 'If the change is trivially small, continue without it. Otherwise ask'
          : 'Ask'
      } the operator in one comment to resume them, then stop.`,
    );
  add({
    key: 'discovery',
    title: 'Discovery & definition',
    assigneeAgentId: ceo,
    description: describe(
      'discovery',
      [
        'Follow the studio-request-triage skill. Decompose discovery for the selected workflow and depth, then summarize findings for the next gate.',
        ...delegation,
      ].join('\n\n'),
    ),
  });
  let gateBlocker = 'discovery';
  if (gate1Applies && deliveryScope !== 'discovery') {
    add({
      key: 'gate1',
      title: 'Gate 1 — Product direction',
      assigneeAgentId: roles['product-owner'] ?? ceo,
      blockedByKeys: ['discovery'],
      executionPolicy: humanGate(t.boardUserId),
      expectedApproval: approval,
      description: describe(
        'gate1',
        'Write the product-direction decision brief in this issue: what is proposed, evidence as links, alternatives, risks, open questions and the exact decision requested. Then mark this issue done to request the operator decision. A brief is not an approval.',
      ),
    });
    add({
      key: 'prototype',
      title: 'Prototype',
      assigneeAgentId: ceo,
      blockedByKeys: ['gate1'],
      description: describe(
        'prototype',
        'Produce reviewable flows and screens for the approved direction. Do not start production code.',
      ),
    });
    gateBlocker = 'prototype';
  }
  if (deliveryScope === 'build') {
    add({
      key: 'gate2',
      title: 'Gate 2 — Build authorization',
      assigneeAgentId: roles.cto ?? ceo,
      blockedByKeys: [gateBlocker],
      executionPolicy: humanGate(t.boardUserId),
      expectedApproval: approval,
      description: describe(
        'gate2',
        'Write the build-authorization brief in this issue: scope, plan, risks, the independent Code Reviewer and the exact decision requested. Then mark this issue done to request the operator decision. A brief is not an approval. The Delivery issue does not exist until the operator approves this gate and releases delivery.',
      ),
    });
  }

  const body = [
    `# Studio request`,
    ``,
    `- requestKey: ${key}`,
    `- templateVersion: ${i.templateVersion ?? 'unknown'}`,
    `- workflow: ${i.workflow}`,
    `- depth: ${i.depth}`,
    `- deliveryScope: ${deliveryScope}`,
    `- gate1Applies: ${gate1Applies}`,
    `- gate1Mode: ${gate1Mode}`,
    `- gate2Mode: ${gate2Mode}`,
    `- projectId: ${projectId ?? 'none'}`,
    `- approverUserId: ${t.boardUserId}`,
    ``,
    `## Brief`,
    ``,
    brief || '(no brief provided)',
    ``,
  ].join('\n');

  return { issues, document: { key: STUDIO_REQUEST_DOCUMENT_KEY, title: 'Studio request', body } };
}

const TASK_RULE = 'Where a skill says otherwise, this task text wins.';
const BLOCKED_RULE =
  'If you are blocked, post one comment saying what is needed and from whom, report this task as blocked and stop.';

const implementationText = ({ cto, productOwner }) => {
  const advisers = [
    cto && `technical questions to ${cto}`,
    productOwner && `product questions to ${productOwner}`,
  ].filter(Boolean);
  return [
    'Gate 2 was approved by the operator. Implement the approved scope, and nothing beyond it. Read the request, the Discovery result and the Gate 2 brief first; they sit beside this task under the same request.',
    '',
    '- Work in the project of this request and prove the change with tests.',
    '- When it works, commit your work locally and check that `git status --short` shows nothing of yours left. The next agents see only what is committed.',
    '- Post one comment with the commit hash, what changed, and the tests you ran with their results. Then report this task done.',
    '- Push or open a pull request only if the project has a remote and its workflow asks for it. Do not merge or deploy.',
    `- If the approved plan leaves a question open: ${advisers.length ? `send ${advisers.join(' and ')} in a new task for that agent, and report this task as blocked by it` : 'ask the operator in one comment and report this task as blocked'}.`,
    '- Do not add review stages to this task. Code review and QA are their own tasks and start when this one is done.',
    '- Never change, close or reassign the Code review, QA or Delivery tasks. You wrote the change, so you cannot judge it.',
    `- ${BLOCKED_RULE}`,
    '',
    TASK_RULE,
  ];
};

/** Shared by code review and QA: how a verdict is given and who may close the task. */
const verdictRules = [
  '- Check the commit named in the task that blocked this one: Implementation, or the fix task in a rework round. No commit is a FAIL. Do not change the code.',
  '- Post one comment that starts with `VERDICT: PASS` or `VERDICT: FAIL`, followed by the evidence.',
  '- Both verdicts complete this task: its goal is the verdict, not a fixed change. In your completion report mark that goal as met, and keep the findings in the comment instead of listing them as remaining work. Paperclip refuses a done report that lists a failed check or an open request, so under verification list only checks of this task itself, such as that the verdict is posted; failing tests of the product belong in the comment.',
  '- Only you close this task. Do not reassign it, and do not create fix tasks; the owner of Delivery does that.',
];

const reviewText = () => [
  'Review the finished implementation independently. If you wrote it, say so in one comment and report this task as blocked.',
  '',
  ...verdictRules,
  '- Give each finding a file and line, what goes wrong and how serious it is. Run the tests yourself.',
  '- Do not merge. Merging is an operator decision.',
  `- ${BLOCKED_RULE}`,
  '',
  TASK_RULE,
];

const qaText = () => [
  'Verify that the finished implementation meets the acceptance criteria of the request.',
  '',
  ...verdictRules,
  '- Evidence, in proportion to the change: test output, an edge-case table, and the kind of testing (real browser, or DOM simulation, or not applicable). If the change needs a real browser and you have none, say so; never claim it.',
  `- ${BLOCKED_RULE}`,
  '',
  TASK_RULE,
];

const deliveryText = ({ engineer, reviewer, qa }) => {
  const again = qa ? `${reviewer} and one new QA task for ${qa}` : reviewer;
  return [
    'You own this task until it is done: never reassign it, and do not do the work of a specialist yourself. It reaches you when code review and QA are done.',
    '',
    '1. Read the verdicts. Count only the latest verdict of each, and only:',
    `   - a code review verdict written by ${reviewer};`,
    qa
      ? `   - a QA verdict written by ${qa}.`
      : '   - this company has no QA Engineer role (not provisioned), so the code review must include the test evidence. Ask the operator for anything it cannot cover.',
    '2. Any FAIL, a missing verdict, or no commit: create one fix task for ' +
      `${engineer} with the findings, then one new review task for ${again}, blocked by the fix. Give them the same rules as the original tasks. The new verdicts replace the old ones. Add the new review tasks as blockers of this task and report it as blocked by them.`,
    '3. At most 2 rework rounds. After that ask the operator in one comment and report this task as blocked.',
    '4. All PASS: post a short summary with the commit hash, the verdicts and the kind of test evidence, then report this task done. Paperclip then asks the Code Reviewer for the final approval.',
    '',
    'Do not create tasks for agents that are paused or not approved; ask the operator in one comment and report this task as blocked.',
    '',
    `## Final approval, for ${reviewer}`,
    '',
    'This part is for you when Paperclip asks you to review this task. Confirm that the verdicts were written by the agents named above and that the commit has not changed since. Do not repeat the full review.',
    '',
    '- To approve, send `PATCH /api/issues/{id}` for this task with exactly `{"status":"done","comment":"<your decision and the evidence you checked>"}` and no other field. Then end your run with `paperclip_finish` if you have that tool.',
    '- If you cannot approve, report the reason with `paperclip_block` and name the operator as the one to decide. The native Runner cannot send a task back from this stage. Without that tool, request changes with status `in_progress` and a comment.',
    '',
    TASK_RULE,
  ];
};

/**
 * Pure: the tasks of an approved build, in creation order. Paperclip runs them:
 * Implementation, then Code review and QA, then Delivery. The CEO owns Delivery
 * and is woken only when both verdicts are in. Only blockers, the final review
 * stage and gate approvals are enforced by the host; the texts are instructions.
 */
export function buildDeliveryPlan({ requestKey, projectId, ...agents }) {
  const names = Object.fromEntries(
    Object.entries(agents)
      .filter(([, a]) => a?.id)
      .map(([role, a]) => [role, `${a.name || role} (agent ${a.id})`]),
  );
  const spec = (key, title, owner, blockedByKeys, text, extra) => ({
    key,
    title,
    description: [studioIssueMarker(requestKey, key), '', ...text(names)].join('\n'),
    parentKey: 'request',
    assigneeAgentId: owner.id,
    blockedByKeys,
    projectId,
    ...extra,
  });
  const { ceo, engineer, reviewer, qa } = agents;
  return [
    spec('implementation', 'Implementation', engineer, [], implementationText),
    spec('review', 'Code review', reviewer, ['implementation'], reviewText),
    ...(qa ? [spec('qa', 'QA verification', qa, ['implementation'], qaText)] : []),
    spec('delivery', 'Delivery', ceo, qa ? ['review', 'qa'] : ['review'], deliveryText, {
      executionPolicy: independentReviewPolicy(reviewer.id),
      reviewerAgentId: reviewer.id,
    }),
  ];
}
