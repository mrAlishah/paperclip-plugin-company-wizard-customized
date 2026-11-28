export interface RoleProvisioning {
  reportsTo: string | null;
  permissions?: { canCreateAgents?: boolean; canCreateSkills?: boolean };
  timeoutSec?: number;
}
export function resolveRoleProvisioning(
  roleTemplate: unknown,
  ceoAgentId: string | null | undefined,
): RoleProvisioning;
