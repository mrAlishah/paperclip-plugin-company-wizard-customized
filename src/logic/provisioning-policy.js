/**
 * Opt-in provisioning behaviors a preset may declare in `preset.meta.json`:
 *
 *   "provisioning": {
 *     "routineStatus": "paused",   // create template routines paused
 *     "ceoHeartbeat": false,       // CEO timer heartbeat off (explicit wakes still work)
 *     "bootstrap": "deferred",     // bootstrap stays unassigned until "Start bootstrap"
 *     "issueStatus": "backlog"     // agent issues described in BOOTSTRAP.md start in backlog
 *   }
 *
 * Only these exact values opt in; anything else keeps the legacy behavior, so
 * presets without the key are unaffected.
 */
export function resolveProvisioningPolicy(preset) {
  const raw = preset?.provisioning;
  const p = raw && typeof raw === 'object' ? raw : {};
  return {
    routineStatus: p.routineStatus === 'paused' ? 'paused' : null,
    ceoHeartbeatEnabled: p.ceoHeartbeat !== false,
    deferBootstrap: p.bootstrap === 'deferred',
    issueStatus: p.issueStatus === 'backlog' ? 'backlog' : null,
    requireHireApproval: p.hireApproval === 'required',
  };
}

export function isIdleProvisioning(policy) {
  return Boolean(
    policy &&
    (policy.routineStatus ||
      policy.ceoHeartbeatEnabled === false ||
      policy.deferBootstrap ||
      policy.issueStatus ||
      policy.requireHireApproval),
  );
}
