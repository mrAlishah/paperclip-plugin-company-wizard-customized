export interface RoleAgentResolution {
  action: 'reuse' | 'adopt' | 'create' | 'skip';
  agent?: any;
  reason?: string;
  candidates?: string[];
  warning?: string;
}
export function resolveRoleAgent(input: {
  roleName: string;
  roleTemplate: any;
  agents: any[] | null | undefined;
  adoptAgentId?: string | null;
}): RoleAgentResolution;
