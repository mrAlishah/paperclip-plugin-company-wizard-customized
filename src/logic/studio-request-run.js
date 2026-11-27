import { buildStudioRequestPlan, studioIssueMarker } from './studio-request.js';

// Statuses Paperclip can assign work to (it rejects pending, paused and terminated agents).
const ELIGIBLE = new Set(['active', 'idle', 'running', 'error']);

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
    const roleAgentIds = {};
    for (const a of live) {
      const role = a.metadata?.templateRole;
      if (role && a.role !== 'ceo' && ELIGIBLE.has(a.status)) roleAgentIds[role] = a.id;
    }
    const plan = buildStudioRequestPlan(
      { ...input, templateVersion },
      { ceoAgentId: ceo.id, boardUserId: client.boardUserId, roleAgentIds },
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
