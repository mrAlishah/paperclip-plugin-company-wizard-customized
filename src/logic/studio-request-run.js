import {
  buildStudioRequestPlan,
  hasIndependentReviewStage,
  independentReviewPolicy,
  studioIssueMarker,
  STUDIO_REQUEST_DOCUMENT_KEY,
} from './studio-request.js';

// Statuses Paperclip can assign work to (it rejects pending, paused and terminated agents).
const ELIGIBLE = new Set(['active', 'idle', 'running', 'error']);

/**
 * QA is mandatory for a build. A QA Engineer that is provisioned but unavailable
 * (paused, pending approval) blocks the build instead of being silently skipped;
 * only a company without the role at all gets a Delivery without a QA stage, and
 * its text says so.
 */
export function qaPrerequisiteError(live) {
  const qaAgents = live.filter((a) => a.metadata?.templateRole === 'qa');
  if (!qaAgents.length || qaAgents.some((a) => ELIGIBLE.has(a.status))) return null;
  return `A QA Engineer is provisioned but not available (status: ${qaAgents[0].status}). QA is mandatory for a build: approve or resume it in Paperclip, then try again.`;
}

const blockerIds = (issue) => {
  if (Array.isArray(issue?.blockedByIssueIds)) return issue.blockedByIssueIds;
  if (Array.isArray(issue?.blockedBy)) return issue.blockedBy.map((b) => b?.id ?? b?.issueId);
  return null;
};

function verifyIssue(spec, issue, ids, companyId) {
  if (!issue?.id) return `${spec.title}: issue could not be read back`;
  if (issue.companyId && issue.companyId !== companyId) return `${spec.title}: wrong company`;
  if (spec.parentKey && issue.parentId !== ids[spec.parentKey])
    return `${spec.title}: wrong parent`;
  const actual = blockerIds(issue);
  const wanted = spec.blockedByKeys.map((k) => ids[k]).sort();
  if (actual === null || [...actual].sort().join(',') !== wanted.join(','))
    return `${spec.title}: blockers do not match the plan`;
  if (spec.expectedApproval) {
    const stage = (issue.executionPolicy?.stages ?? []).find((s) => s?.type === 'approval');
    const ok = (stage?.participants ?? []).some(
      (p) => p?.type === spec.expectedApproval.type && p?.userId === spec.expectedApproval.id,
    );
    if (!ok) return `${spec.title}: the approval stage for the operator is missing`;
  }
  return null;
}

/**
 * Create (or resume) a Studio request tree. Nothing is assigned, so nothing can
 * wake, until every issue, blocker, approval stage and the request document has
 * been read back. Resubmitting the same requestKey converges on the same tree.
 */
export async function runStudioRequest(client, companyId, input, { templateVersion } = {}) {
  const created = [];
  const ids = {};
  try {
    const agents = await client.listAgents(companyId);
    const live = (Array.isArray(agents) ? agents : []).filter((a) => a?.status !== 'terminated');
    const ceo = live.find((a) => a.role === 'ceo');
    if (!ceo || !ELIGIBLE.has(ceo.status))
      return {
        error: `The CEO is not ready (status: ${ceo?.status ?? 'missing'}). Approve or resume it in Paperclip, then submit again.`,
      };
    if ((input?.deliveryScope ?? 'build') === 'build') {
      const qaError = qaPrerequisiteError(live);
      if (qaError) return { error: qaError };
    }
    const roleAgentIds = {};
    for (const a of live) {
      const role = a.metadata?.templateRole;
      if (role && a.role !== 'ceo' && ELIGIBLE.has(a.status)) roleAgentIds[role] = a.id;
    }
    const unavailableRoles = live
      .filter((a) => a.role !== 'ceo' && a.metadata?.templateRole && !ELIGIBLE.has(a.status))
      .map((a) => a.metadata.templateRole)
      .filter((r) => ['cto', 'product-owner', 'qa', 'code-reviewer'].includes(r));
    const plan = buildStudioRequestPlan(
      { ...input, templateVersion },
      { ceoAgentId: ceo.id, boardUserId: client.boardUserId, roleAgentIds, unavailableRoles },
    );
    if (plan.error) return { error: plan.error };

    const listed = await client.listIssues(companyId, { q: input.requestKey });
    for (const issue of Array.isArray(listed) ? listed : [])
      for (const spec of plan.issues)
        if (issue?.description?.includes(studioIssueMarker(input.requestKey, spec.key)))
          ids[spec.key] = issue.id;

    for (const spec of plan.issues) {
      if (ids[spec.key]) continue;
      const issue = await client.createIssue(companyId, {
        title: spec.title,
        description: spec.description,
        status: 'todo',
        parentId: spec.parentKey ? ids[spec.parentKey] : undefined,
        projectId: spec.projectId || undefined,
        blockedByIssueIds: spec.blockedByKeys.length
          ? spec.blockedByKeys.map((k) => ids[k])
          : undefined,
        executionPolicy: spec.executionPolicy || undefined,
      });
      ids[spec.key] = issue.id;
      created.push(issue.id);
    }

    const rootId = ids.request;
    let existingDoc = null;
    try {
      existingDoc = await client.getIssueDocument(rootId, plan.document.key);
    } catch {
      existingDoc = null;
    }
    if (existingDoc?.body !== plan.document.body)
      await client.putIssueDocument(rootId, plan.document.key, {
        title: plan.document.title,
        format: 'markdown',
        body: plan.document.body,
        ...(existingDoc?.latestRevisionId ? { baseRevisionId: existingDoc.latestRevisionId } : {}),
      });
    const written = await client.getIssueDocument(rootId, plan.document.key);
    if (written?.body !== plan.document.body)
      return {
        error: 'The studio-request document could not be verified. Submit again to resume.',
        requestIssueId: rootId,
        createdIssueIds: created,
      };

    const current = {};
    for (const spec of plan.issues) {
      current[spec.key] = await client.getIssue(ids[spec.key]);
      const problem = verifyIssue(spec, current[spec.key], ids, companyId);
      if (problem)
        return {
          error: `Verification failed, nothing was started: ${problem}. Submit again to resume or fix it in Paperclip.`,
          requestIssueId: rootId,
          createdIssueIds: created,
        };
    }

    // Release: blocked phases first, Discovery last. Never take over an existing assignee.
    const warnings = [];
    const order = [
      ...plan.issues.filter((s) => s.key !== 'discovery'),
      ...plan.issues.filter((s) => s.key === 'discovery'),
    ];
    for (const spec of order) {
      if (!spec.assigneeAgentId) continue;
      const issue = current[spec.key];
      if (issue.assigneeAgentId === spec.assigneeAgentId) continue;
      if (issue.assigneeAgentId || issue.assigneeUserId) {
        warnings.push(`${spec.title} is already assigned and was left unchanged.`);
        continue;
      }
      await client.updateIssue(ids[spec.key], { assigneeAgentId: spec.assigneeAgentId });
    }
    return {
      requestIssueId: rootId,
      identifier: current.request?.identifier,
      issueIds: ids,
      createdIssueIds: created,
      released: true,
      warnings,
    };
  } catch (err) {
    return {
      error: `${err instanceof Error ? err.message : String(err)}. Nothing further was started; submit the same request again to resume.`,
      requestIssueId: ids.request,
      createdIssueIds: created,
    };
  }
}

const docField = (body, name) =>
  body?.match(new RegExp(`^- ${name}: (.+)$`, 'm'))?.[1]?.trim() ?? null;

/**
 * Delivery description. The operating rules are instructions to agents, NOT host
 * enforcement: a demo showed a re-review assigned to the change's author, so the
 * independent reviewer is named explicitly and the hand-off rules are spelled out.
 */
export function deliveryDescription(requestKey, reviewer, extra = {}) {
  const { qa, cto, productOwner, workflow, depth } = extra;
  const nm = (a, fallback) => (a?.id ? `${a.name || fallback} (agent ${a.id})` : `the ${fallback}`);
  const who = nm(reviewer, 'Code Reviewer');
  const lines = [
    studioIssueMarker(requestKey, 'delivery'),
    '',
    'Gate 2 was approved by the operator. Decompose delivery. You coordinate; you do not replace a mandatory or needed specialist.',
    '',
    `Required (every depth${depth ? `, this request is ${depth}` : ''}), proportionate to the change:`,
    `- Independent code review by ${who}. Native review stage on this issue (host-enforced for completing Delivery). Every review issue you create is assigned to that agent, never to the author.`,
    qa
      ? `- QA verification by ${nm(qa, 'QA Engineer')}. Native QA review stage on this issue (host-enforced). Create a QA task for that agent after implementation: test output, an edge-case table, and state whether browser testing was done.`
      : '- QA: this company has no QA Engineer role (not provisioned). The reviewer records test evidence; state the kind of evidence and ask the operator for anything you cannot produce.',
    '',
    'Conditional:',
    `- CTO${cto?.id ? ` (agent ${cto.id})` : ''}: create a technical assessment task BEFORE implementation when the work needs technical planning, an architecture decision or has meaningful technical risk (always for existing source code${workflow === 'new_idea' ? ' and new ideas' : ''}; for an existing repository unless the change is trivially small).`,
    `- Product Owner${productOwner?.id ? ` (agent ${productOwner.id})` : ''}: involve when acceptance criteria or product decisions are needed (always for a new idea).`,
    '- Market and UX research: only if the request needs them; none by default in Lean.',
    '',
    'Operating rules (agent instructions; only the two review stages above are host-enforced, the operator verifies the rest):',
    '- Create the tasks up front with native dependencies (blockedByIssueIds) so each owner starts when its blockers are done: assessment, implementation, then review and QA (both blocked by implementation). Close each review or QA task (done) when its verdict is posted.',
    '- Never reassign a task back to its implementer after review, and never review work you wrote.',
    '- Do not create tasks for agents that are paused or not approved; ask the operator once and stop.',
    '- State the kind of test evidence you produced (real browser, or DOM simulation). If no real-browser run is available, ask the operator for browser acceptance instead of claiming it.',
    '- When blocked, post one comment saying what is needed and from whom, then stop.',
  ];
  return lines.join('\n');
}

/**
 * Create the Delivery issue only after the operator's recorded Gate 2 approval.
 * Paperclip lets agents edit blockers and policies, so a pre-created Delivery
 * issue could be opened without the operator. Here the runtime-written decision
 * state is verified first, and Delivery does not exist before that.
 */
export async function releaseStudioDelivery(client, companyId, { requestIdentifier } = {}) {
  try {
    if (typeof requestIdentifier !== 'string' || !requestIdentifier.trim())
      return { error: 'A request identifier (for example STU-4) is required.' };
    const wanted = requestIdentifier.trim();
    const found = await client.listIssues(companyId, { q: wanted });
    const root = (Array.isArray(found) ? found : []).find(
      (i) => i?.identifier === wanted && i.companyId === companyId,
    );
    const requestKey = root?.description?.match(/studio-request:(req-[a-z0-9-]+):request/)?.[1];
    if (!root || !requestKey)
      return { error: `${wanted} is not a Studio request in this company.` };

    const doc = await client.getIssueDocument(root.id, STUDIO_REQUEST_DOCUMENT_KEY);
    const approver = docField(doc?.body, 'approverUserId');
    const scope = docField(doc?.body, 'deliveryScope');
    if (scope !== 'build') return { error: 'Only a build-scope request has a Delivery phase.' };
    if (!approver)
      return { error: 'The request records no operator approver; it cannot be released.' };

    const listed = await client.listIssues(companyId, { q: requestKey });
    const find = (key) =>
      (Array.isArray(listed) ? listed : []).find((i) =>
        i?.description?.includes(studioIssueMarker(requestKey, key)),
      );
    const gate2 = find('gate2');
    if (!gate2) return { error: 'Gate 2 of this request could not be found.' };
    const existing = find('delivery');
    // Assignment is the last step, so an unassigned Delivery is an interrupted release.
    const prior = existing && (await client.getIssue(existing.id));
    if (prior?.assigneeAgentId || prior?.assigneeUserId)
      return { deliveryIssueId: existing.id, alreadyReleased: true };

    const g = await client.getIssue(gate2.id);
    const stage = (g?.executionPolicy?.stages ?? []).find((s) => s?.type === 'approval');
    const onlyOperator =
      stage?.participants?.length === 1 &&
      stage.participants[0].type === 'user' &&
      stage.participants[0].userId === approver;
    const state = g?.executionState;
    const approved =
      g?.status === 'done' &&
      state?.status === 'completed' &&
      state?.lastDecisionOutcome === 'approved' &&
      Array.isArray(state?.completedStageIds) &&
      state.completedStageIds.includes(stage?.id);
    if (!onlyOperator || !approved)
      return {
        error:
          'Gate 2 has no recorded approval by the operator. Approve it in Paperclip first. If its approval stage was changed, restore it and approve again.',
      };

    const agents = await client.listAgents(companyId);
    const live = (Array.isArray(agents) ? agents : []).filter((a) => a?.status !== 'terminated');
    const ceo = live.find((a) => a.role === 'ceo');
    if (!ceo || !ELIGIBLE.has(ceo.status))
      return { error: `The CEO is not ready (status: ${ceo?.status ?? 'missing'}).` };
    if (!live.some((a) => a.metadata?.templateRole === 'code-reviewer' && ELIGIBLE.has(a.status)))
      return { error: 'Delivery needs an eligible non-author Code Reviewer.' };

    const qaError = qaPrerequisiteError(live);
    if (qaError) return { error: qaError };
    const reviewer = live.find(
      (a) => a.metadata?.templateRole === 'code-reviewer' && ELIGIBLE.has(a.status),
    );
    const byRole = (r) =>
      live.find((a) => a.metadata?.templateRole === r && ELIGIBLE.has(a.status));
    const qa = byRole('qa');
    const created =
      existing ??
      (await client.createIssue(companyId, {
        title: 'Delivery',
        description: deliveryDescription(requestKey, reviewer, {
          qa,
          cto: byRole('cto'),
          productOwner: byRole('product-owner'),
          workflow: docField(doc?.body, 'workflow'),
          depth: docField(doc?.body, 'depth'),
        }),
        executionPolicy: independentReviewPolicy(reviewer.id, qa?.id),
        status: 'todo',
        parentId: root.id,
        projectId: g.projectId || undefined,
      }));
    const verified = await client.getIssue(created.id);
    if (verified?.parentId !== root.id)
      return {
        error: 'Delivery was created but could not be verified; nothing was started.',
        deliveryIssueId: created.id,
      };
    if (!hasIndependentReviewStage(verified.executionPolicy, reviewer.id))
      return {
        error:
          'Delivery was created but its independent review stage could not be verified; nothing was started. Check the Delivery issue in Paperclip.',
        deliveryIssueId: created.id,
      };
    if (qa && !hasIndependentReviewStage(verified.executionPolicy, qa.id))
      return {
        error:
          'Delivery was created but its QA review stage could not be verified; nothing was started. Check the Delivery issue in Paperclip.',
        deliveryIssueId: created.id,
      };
    await client.updateIssue(created.id, { assigneeAgentId: ceo.id });
    return { deliveryIssueId: created.id, released: true, qaStage: Boolean(qa) };
  } catch (err) {
    return {
      error: `${err instanceof Error ? err.message : String(err)}. Nothing further was started.`,
    };
  }
}
