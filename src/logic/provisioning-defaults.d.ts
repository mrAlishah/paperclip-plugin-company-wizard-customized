export interface ProvisioningDefaults {
  idle: boolean;
  routineStatus: 'active' | 'paused';
  ceoHeartbeatEnabled: boolean;
  permissionBypass: boolean;
}

export function resolveProvisioningDefaults(
  presetMeta?: { provisioning?: { idleByDefault?: boolean } } | null,
): ProvisioningDefaults;
