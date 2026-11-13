import type { EffectiveStudioGates } from './studio-gates.js';

export const STUDIO_STATE_DOCUMENT_KEY: string;
export const STUDIO_STATE_FORMAT: string;
export function sha256(text: string): string;
export function buildStudioState(
  gates: Pick<EffectiveStudioGates, 'requested' | 'authority'>,
  docs: Record<string, string>,
  companyId?: string,
): {
  format: string;
  companyId?: string;
  requested: { gate1: string; gate2: string };
  authority: Record<string, string> | null;
  files: Record<string, { sha256: string; content: string }>;
};
export function encodeStudioState(state: unknown): string;
export function restoreStudioState(
  raw: unknown,
  now?: Date,
  companyId?: string | null,
): {
  gates: { gate1: 'human' | 'delegated' | 'auto'; gate2: 'human' | 'delegated' | 'auto' };
  authority: { version: string; approvedBy: string; approvedAt: string; confirmed: true } | null;
  historicalAuthority: {
    version: string;
    approvedBy: string;
    approvedAt: string;
    companyId: string | null;
  } | null;
  files: Record<string, string>;
  warnings: string[];
} | null;
