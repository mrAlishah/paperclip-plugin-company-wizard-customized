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
  const missing = (t.unavailableRoles || []).filter((r) => r !== 'code-reviewer');
  if (missing.length)
    delegation.push(
      `These roles exist but are not available (paused or not approved): ${missing.join(', ')}. Their work falls back to you only for coordination; ask the operator to resume the ones this request needs, then stop.`,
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
