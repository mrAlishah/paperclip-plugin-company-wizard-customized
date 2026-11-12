import type { EffectiveStudioGates } from './studio-gates.js';

export const STUDIO_STATE_DOCUMENT_KEY: string;
export const STUDIO_STATE_FORMAT: string;
export function sha256(text: string): string;
export function buildStudioState(
  gates: Pick<EffectiveStudioGates, 'requested' | 'authority'>,
  docs: Record<string, string>,
): {
  format: string;
  requested: { gate1: string; gate2: string };
  authority: Record<string, string> | null;
  files: Record<string, { sha256: string; content: string }>;
};
export function encodeStudioState(state: unknown): string;
export function restoreStudioState(
  raw: unknown,
  now?: Date,
): {
  gates: { gate1: 'human' | 'delegated' | 'auto'; gate2: 'human' | 'delegated' | 'auto' };
  authority: { version: string; approvedBy: string; approvedAt: string; confirmed: true } | null;
  files: Record<string, string>;
  warnings: string[];
} | null;
