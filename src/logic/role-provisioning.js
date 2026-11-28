const MAX_TIMEOUT_SEC = 86400;
const PERMISSION_KEYS = ['canCreateAgents', 'canCreateSkills'];

/**
 * Optional hire hints from a role's `role.meta.json` -> `provisioning`.
 * They apply to NEW hires only; reused agents keep their native settings.
 *
 * - `reportsTo: null`  hire without a manager (default: report to the CEO).
 * - `permissions`      only `canCreateAgents` / `canCreateSkills`, booleans only.
 * - `timeoutSec`       positive integer run timeout (seconds), at most one day.
 *
 * Unknown or invalid hints are ignored (fail safe: the default hire is unchanged).
 */
export function resolveRoleProvisioning(roleTemplate, ceoAgentId) {
  const p =
    roleTemplate && typeof roleTemplate.provisioning === 'object' && roleTemplate.provisioning
      ? roleTemplate.provisioning
      : {};
  const permissions = {};
  if (p.permissions && typeof p.permissions === 'object') {
    for (const key of PERMISSION_KEYS) {
      if (typeof p.permissions[key] === 'boolean') permissions[key] = p.permissions[key];
    }
  }
  const timeoutSec =
    Number.isInteger(p.timeoutSec) && p.timeoutSec > 0 && p.timeoutSec <= MAX_TIMEOUT_SEC
      ? p.timeoutSec
      : undefined;
  return {
    reportsTo: p.reportsTo === null ? null : ceoAgentId,
    ...(Object.keys(permissions).length ? { permissions } : {}),
    ...(timeoutSec !== undefined ? { timeoutSec } : {}),
  };
}
