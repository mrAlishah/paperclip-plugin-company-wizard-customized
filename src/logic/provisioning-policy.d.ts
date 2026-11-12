export interface ProvisioningPolicy {
  routineStatus: 'paused' | null;
  ceoHeartbeatEnabled: boolean;
  deferBootstrap: boolean;
  issueStatus: 'backlog' | null;
}

export function resolveProvisioningPolicy(preset: unknown): ProvisioningPolicy;
export function isIdleProvisioning(policy: ProvisioningPolicy | null | undefined): boolean;
