/**
 * Provisioning posture derived from preset metadata. An idle preset
 * (`provisioning.idleByDefault: true`) must not start any work, wake any agent
 * or enable any unattended permission bypass until the operator acts.
 */
export function resolveProvisioningDefaults(presetMeta) {
  const idle = presetMeta?.provisioning?.idleByDefault === true;
  return {
    idle,
    routineStatus: idle ? 'paused' : 'active',
    ceoHeartbeatEnabled: !idle,
    permissionBypass: !idle,
    skipModuleIssues: idle,
  };
}
