const norm = (value) =>
  String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
const ids = (list) => list.map((a) => a.id).join(', ');

/**
 * Decide what a provisioning run does about one role's agent in an existing company.
 *
 * Identity is the native `metadata.templateRole` marker, never a display name:
 * - exactly one marked agent            -> `reuse` (settings are preserved by the caller)
 * - several marked agents               -> `skip` (ambiguous, nothing is changed)
 * - explicit `adoptAgentId`             -> `adopt` that agent (only for roles that opt in via
 *                                          `provisioning.manualAdoption`, only if it is
 *                                          unmarked and has the role's Paperclip role)
 * - opt-in role with unmarked agents
 *   named like the role                 -> `skip` with the candidates listed: a name alone is
 *                                          not proof, and no duplicate is created silently
 * - otherwise                           -> `create`
 * `skip` never deletes, renames or edits anything.
 */
export function resolveRoleAgent({ roleName, roleTemplate, agents, adoptAgentId }) {
  const live = (Array.isArray(agents) ? agents : []).filter(
    (a) => a && a.id && a.status !== 'terminated',
  );
  const managed = live.filter((a) => a.metadata?.templateRole === roleName);
  if (managed.length === 1) return { action: 'reuse', agent: managed[0] };
  if (managed.length > 1)
    return {
      action: 'skip',
      reason: 'ambiguous_managed',
      candidates: managed.map((a) => a.id),
      warning: `Several agents are marked as the "${roleName}" role (${ids(managed)}); none was changed and no new one was hired. Remove the extra marker(s) in Paperclip, then run again.`,
    };

  const optIn = roleTemplate?.provisioning?.manualAdoption === true;
  const wantedRole = roleTemplate?.paperclipRole || 'general';

  if (adoptAgentId) {
    if (!optIn)
      return {
        action: 'skip',
        reason: 'adoption_not_supported',
        candidates: [],
        warning: `The "${roleName}" role does not support adopting an existing agent; nothing was changed.`,
      };
    const target = live.find((a) => a.id === adoptAgentId);
    if (!target)
      return {
        action: 'skip',
        reason: 'adopt_target_missing',
        candidates: [],
        warning: `Agent ${adoptAgentId} was not found (or is terminated); nothing was adopted for "${roleName}" and no new one was hired.`,
      };
    if (target.metadata?.templateRole)
      return {
        action: 'skip',
        reason: 'adopt_target_owned',
        candidates: [target.id],
        warning: `Agent ${target.id} is already marked as "${target.metadata.templateRole}" and was not adopted for "${roleName}".`,
      };
    if (target.role !== wantedRole)
      return {
        action: 'skip',
        reason: 'adopt_target_role_mismatch',
        candidates: [target.id],
        warning: `Agent ${target.id} has Paperclip role "${target.role}", not "${wantedRole}"; it was not adopted for "${roleName}".`,
      };
    return { action: 'adopt', agent: target };
  }

  if (!optIn) return { action: 'create' };
  const wantedName = norm(roleTemplate?.title);
  const candidates = live.filter(
    (a) =>
      !a.metadata?.templateRole &&
      a.role === wantedRole &&
      (norm(a.name) === wantedName || norm(a.title) === wantedName),
  );
  if (candidates.length === 0) return { action: 'create' };
  return {
    action: 'skip',
    reason: candidates.length === 1 ? 'unmarked_candidate' : 'ambiguous_candidates',
    candidates: candidates.map((a) => a.id),
    warning: `An existing agent named like "${roleTemplate?.title}" (${ids(candidates)}) is not marked as the "${roleName}" role. A name alone is not proof, so it was not adopted and no duplicate was hired. To adopt it, run again with adoptAgents {"${roleName}": "<agent id>"}; otherwise rename it.`,
  };
}
