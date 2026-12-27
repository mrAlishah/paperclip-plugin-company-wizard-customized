const MAX_TIMEOUT_SEC = 86400;
const PERMISSION_KEYS = ['canCreateAgents', 'canCreateSkills'];
// Adapters whose sign-in Paperclip can resolve from the operator's default account.
const ADAPTER_PROVIDERS = { claude_local: 'anthropic', codex_local: 'openai' };

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readPermissions(value) {
  const permissions = {};
  if (isRecord(value)) {
    for (const key of PERMISSION_KEYS) {
      if (typeof value[key] === 'boolean') permissions[key] = value[key];
    }
  }
  return permissions;
}

function readTimeoutSec(value) {
  return Number.isInteger(value) && value > 0 && value <= MAX_TIMEOUT_SEC ? value : undefined;
}

/**
 * Optional hire hints from a role's `role.meta.json` -> `provisioning`.
 * They apply to NEW hires only; reused agents keep their native settings.
 *
 * - `reportsTo: null`  hire without a manager (default: report to the CEO).
 * - `permissions`      only `canCreateAgents` / `canCreateSkills`, booleans only.
 * - `timeoutSec`       positive integer run timeout (seconds), at most one day.
 *
 * Unknown or invalid hints are ignored (fail safe: the default hire is unchanged).
 *
 * `presetSettings` (see resolvePresetAgentSettings) refines them per preset:
 * the preset's entry for the role wins, then the role's own hint, then the
 * preset's team default.
 */
export function resolveRoleProvisioning(roleTemplate, ceoAgentId, presetSettings) {
  const p = isRecord(roleTemplate?.provisioning) ? roleTemplate.provisioning : {};
  const team = presetSettings?.team ?? {};
  const own = presetSettings?.own ?? {};
  const permissions = {
    ...readPermissions(team.permissions),
    ...readPermissions(p.permissions),
    ...readPermissions(own.permissions),
  };
  const timeoutSec =
    readTimeoutSec(own.timeoutSec) ??
    readTimeoutSec(p.timeoutSec) ??
    readTimeoutSec(team.timeoutSec);
  return {
    reportsTo: p.reportsTo === null ? null : ceoAgentId,
    ...(Object.keys(permissions).length ? { permissions } : {}),
    ...(timeoutSec !== undefined ? { timeoutSec } : {}),
  };
}

/**
 * Standard settings a preset gives its NEW hires, from `preset.meta.json` ->
 * `provisioning.agents`: `defaults` for the whole team and `roles.<role>` for
 * one role. Presets without this block keep the previous behavior.
 */
export function resolvePresetAgentSettings(presetMeta, roleName) {
  const agents = presetMeta?.provisioning?.agents;
  if (!isRecord(agents)) return { team: {}, own: {} };
  const own =
    isRecord(agents.roles) && Object.hasOwn(agents.roles, roleName) ? agents.roles[roleName] : {};
  return {
    team: isRecord(agents.defaults) ? agents.defaults : {},
    own: isRecord(own) ? own : {},
  };
}

/**
 * Adapter and model for one new hire. The preset decides only while the operator
 * left the wizard's team setting untouched (default adapter, no model). Any other
 * choice in the wizard applies to the whole team, as before.
 */
export function resolveHireAdapter(userCeoAdapter, presetSettings, defaultType) {
  const user = isRecord(userCeoAdapter) ? userCeoAdapter : {};
  const text = (value) => (typeof value === 'string' ? value.trim() : '');
  const operatorChose =
    Boolean(text(user.model)) || (Boolean(text(user.type)) && text(user.type) !== defaultType);
  if (operatorChose) return user;
  const pick = (key) => text(presetSettings?.own?.[key]) || text(presetSettings?.team?.[key]);
  const type = pick('adapter');
  const model = pick('model');
  return { ...user, ...(type ? { type } : {}), ...(model ? { model } : {}) };
}

/**
 * Connection setting for one new hire: `connection: "operator-default"` tells
 * Paperclip to use the default account of the person responsible for the run.
 * It names no account and carries no credential, so it works in every company and
 * may be set before that account is connected.
 */
export function resolveHireConnection(presetSettings, adapterType) {
  const choice = presetSettings?.own?.connection ?? presetSettings?.team?.connection;
  const provider = Object.hasOwn(ADAPTER_PROVIDERS, adapterType)
    ? ADAPTER_PROVIDERS[adapterType]
    : undefined;
  if (choice !== 'operator-default' || !provider) return undefined;
  // `method` is a wire hint only; the account's own sign-in method is used.
  return { provider, method: 'subscription', mode: 'responsible_user' };
}
