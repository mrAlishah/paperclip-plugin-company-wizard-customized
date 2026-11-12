export type StudioGateMode = 'human' | 'delegated' | 'auto';

export interface StudioAuthorityInput {
  version?: string;
  approvedBy?: string;
  approvedAt?: string;
  confirmed?: boolean;
}

export interface StudioAuthority {
  version: string;
  approvedBy: string;
  approvedAt: string;
}

export interface EffectiveStudioGates {
  gate1: StudioGateMode;
  gate2: StudioGateMode;
  requested: { gate1: StudioGateMode; gate2: StudioGateMode };
  authority: StudioAuthority | null;
  warnings: string[];
}

export const STUDIO_GATE_MODES: string[];

export function normalizeStudioGates(...layers: unknown[]): {
  gate1: StudioGateMode;
  gate2: StudioGateMode;
  warnings: string[];
};

export function validateAuthorityApproval(
  authority: unknown,
  now?: Date,
): { valid: true; authority: StudioAuthority } | { valid: false; reason: string };

export function resolveEffectiveGates(
  requested: unknown,
  authority: unknown,
  now?: Date,
): EffectiveStudioGates;

export function syncManagedBlocks(edited: string, generated: string | undefined): string;
export function wrapManagedBlock(id: string, body: string): string;
export function refreshManagedText(current: unknown, generated: string, id: string): string | null;
