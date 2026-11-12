export const STUDIO_GATE_MODES: string[];

export function normalizeStudioGates(...layers: unknown[]): {
  gate1: 'human' | 'delegated' | 'auto';
  gate2: 'human' | 'delegated' | 'auto';
  warnings: string[];
};
