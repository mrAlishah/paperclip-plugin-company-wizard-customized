import {
  buildDeliveryPlan,
  buildStudioRequestPlan,
  hasIndependentReviewStage,
  studioIssueMarker,
  STUDIO_REQUEST_DOCUMENT_KEY,
} from './studio-request.js';

// Statuses Paperclip can assign work to (it rejects pending, paused and terminated agents).
const ELIGIBLE = new Set(['active', 'idle', 'running', 'error']);

/**
 * QA is mandatory for a build. A QA Engineer that is provisioned but unavailable
 * (paused, pending approval) blocks the build instead of being silently skipped;
 * only a company without the role at all gets a Delivery without QA, and its text
 * says so.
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
  if (
    spec.reviewerAgentId &&
    !hasIndependentReviewStage(issue.executionPolicy, spec.reviewerAgentId)
  )
    return `${spec.title}: its independent review stage is missing`;
  return null;
}

/**
 * Issue ids an earlier, possibly interrupted attempt already created, by spec key.
 * A cancelled issue is returned only when there is no other one for its key.
 */
async function findExisting(client, companyId, requestKey, keys) {
  const listed = await client.listIssues(companyId, { q: requestKey });
  const ids = {};
  for (const issue of Array.isArray(listed) ? listed : [])
    for (const key of keys)
      if (
        issue?.description?.includes(studioIssueMarker(requestKey, key)) &&
        (!ids[key] || issue.status !== 'cancelled')
      )
        ids[key] = issue.id;
  return ids;
}

/** Create the issues that do not exist yet, unassigned. Fills `ids` and `created` as it goes. */
async function createMissing(client, companyId, specs, ids, created) {
  for (const spec of specs) {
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
}

/** Bring issues of an earlier attempt in line with the plan. Only call it while no work can start. */
async function updateLeftovers(client, companyId, specs, ids) {
  for (const spec of specs) {
    const issue = await client.getIssue(ids[spec.key]);
    if (issue.description === spec.description && !verifyIssue(spec, issue, ids, companyId))
      continue;
    await client.updateIssue(issue.id, {
      description: spec.description,
      blockedByIssueIds: spec.blockedByKeys.map((k) => ids[k]),
      executionPolicy: spec.executionPolicy ?? null,
    });
  }
}

/** Read every issue back; `problem` names the first one that differs from its spec. */
async function readBack(client, companyId, specs, ids) {
  const current = {};
  for (const spec of specs) {
    current[spec.key] = await client.getIssue(ids[spec.key]);
    const problem = verifyIssue(spec, current[spec.key], ids, companyId);
    if (problem) return { current, problem };
  }
  return { current, problem: null };
}

/** Assign in the given order. Never take over an existing assignee. */
async function assignInOrder(client, specs, ids, current) {
  const warnings = [];
  for (const spec of specs) {
    if (!spec.assigneeAgentId) continue;
    const issue = current[spec.key];
    if (issue.assigneeAgentId === spec.assigneeAgentId) continue;
    if (issue.assigneeAgentId || issue.assigneeUserId) {
      warnings.push(`${spec.title} is already assigned and was left unchanged.`);
      continue;
    }
    await client.updateIssue(ids[spec.key], { assigneeAgentId: spec.assigneeAgentId });
  }
  return warnings;
}

/**
 * Create (or resume) a Studio request tree. Nothing is assigned, so nothing can
 * wake, until every issue, blocker, approval stage and the request document has
 * been read back. Resubmitting the same requestKey converges on the same tree.
 */
export async function runStudioRequest(client, companyId, input, { templateVersion } = {}) {
  const created = [];
  let ids = {};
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

    ids = await findExisting(
      client,
      companyId,
      input.requestKey,
      plan.issues.map((spec) => spec.key),
    );
    await createMissing(client, companyId, plan.issues, ids, created);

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

    const { current, problem } = await readBack(client, companyId, plan.issues, ids);
    if (problem)
      return {
        error: `Verification failed, nothing was started: ${problem}. Submit again to resume or fix it in Paperclip.`,
        requestIssueId: rootId,
        createdIssueIds: created,
      };

    // Release: blocked phases first, Discovery last.
    const warnings = await assignInOrder(
      client,
      [
        ...plan.issues.filter((spec) => spec.key !== 'discovery'),
        ...plan.issues.filter((spec) => spec.key === 'discovery'),
      ],
      ids,
      current,
    );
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

const isOwned = (issue) => Boolean(issue?.assigneeAgentId || issue?.assigneeUserId);

const docField = (body, name) =>
  body?.match(new RegExp(`^- ${name}: (.+)$`, 'm'))?.[1]?.trim() ?? null;

/**
 * Create the delivery task graph only after the operator's recorded Gate 2 approval.
 * Paperclip lets agents edit blockers and policies, so a pre-created Delivery
 * issue could be opened without the operator. Here the runtime-written decision
 * state is verified first, and no delivery issue exists before that. Releasing
 * again after an interruption completes the same graph, also when an earlier
 * version started it or the team changed in between.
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

    const taskKeys = ['implementation', 'review', 'qa', 'delivery'];
    const ids = await findExisting(client, companyId, requestKey, ['gate2', ...taskKeys]);
    if (!ids.gate2) return { error: 'Gate 2 of this request could not be found.' };
    const prior = {};
    for (const key of taskKeys) if (ids[key]) prior[key] = await client.getIssue(ids[key]);
    const cancelled = Object.values(prior).filter((i) => i.status === 'cancelled');
    if (cancelled.length && cancelled.length < Object.keys(prior).length)
      return {
        error: `${cancelled.map((i) => i.title).join(' and ')} of this request was cancelled. Reopen it in Paperclip, or cancel the other delivery tasks too and release again to start over.`,
        deliveryIssueId: ids.delivery,
      };
    if (cancelled.length)
      for (const key of taskKeys) {
        delete prior[key];
        delete ids[key];
      }
    // Suite 0.9.5 and earlier created Delivery alone.
    const wholeGraph = prior.implementation ? prior.review && prior.delivery : prior.delivery;
    if (wholeGraph && Object.values(prior).every(isOwned))
      return { deliveryIssueId: ids.delivery, alreadyReleased: true };

    const g = await client.getIssue(ids.gate2);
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
    const byRole = (role) =>
      live.find((a) => a.metadata?.templateRole === role && ELIGIBLE.has(a.status));
    const reviewer = byRole('code-reviewer');
    if (!reviewer) return { error: 'Delivery needs an eligible non-author Code Reviewer.' };
    const engineer = byRole('engineer');
    if (!engineer) {
      const status = live.find((a) => a.metadata?.templateRole === 'engineer')?.status ?? 'missing';
      return {
        error: `Delivery needs an available Software Engineer (status: ${status}). Approve or resume it in Paperclip, then release again.`,
      };
    }
    const qaError = qaPrerequisiteError(live);
    if (qaError) return { error: qaError };

    const specs = buildDeliveryPlan({
      requestKey,
      projectId: g.projectId,
      ceo,
      engineer,
      reviewer,
      qa: byRole('qa'),
      cto: byRole('cto'),
      productOwner: byRole('product-owner'),
    });
    ids.request = root.id;
    await createMissing(client, companyId, specs, ids, []);
    // Implementation blocks the rest and is assigned last: until then nothing has started.
    if (!isOwned(prior.implementation))
      await updateLeftovers(
        client,
        companyId,
        specs.filter((spec) => prior[spec.key]),
        ids,
      );
    const { current, problem } = await readBack(client, companyId, specs, ids);
    if (problem)
      return {
        error: `Verification failed, nothing was started: ${problem}. Release again to resume or fix it in Paperclip.`,
        deliveryIssueId: ids.delivery,
      };
    // Everything that waits first, Implementation last: only then can work start.
    const warnings = await assignInOrder(client, [...specs].reverse(), ids, current);
    return { deliveryIssueId: ids.delivery, released: true, warnings };
  } catch (err) {
    return {
      error: `${err instanceof Error ? err.message : String(err)}. Nothing further was started; release again to resume.`,
    };
  }
}
