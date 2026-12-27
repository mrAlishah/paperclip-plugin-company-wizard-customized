export interface RoleProvisioning {
  reportsTo: string | null;
  permissions?: { canCreateAgents?: boolean; canCreateSkills?: boolean };
  timeoutSec?: number;
}
export interface PresetAgentSettings {
  team: Record<string, unknown>;
  own: Record<string, unknown>;
}
export interface HireConnection {
  provider: 'anthropic' | 'openai';
  method: 'subscription';
  mode: 'responsible_user';
}
export function resolveRoleProvisioning(
  roleTemplate: unknown,
  ceoAgentId: string | null | undefined,
  presetSettings?: PresetAgentSettings,
): RoleProvisioning;
export function resolvePresetAgentSettings(
  presetMeta: unknown,
  roleName: string,
): PresetAgentSettings;
export function resolveHireAdapter(
  userCeoAdapter: Record<string, unknown> | null | undefined,
  presetSettings: PresetAgentSettings,
  defaultType: string,
): Record<string, unknown>;
export function resolveHireConnection(
  presetSettings: PresetAgentSettings,
  adapterType: string,
): HireConnection | undefined;
