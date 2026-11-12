export const STUDIO_GATE_MODES = ['human', 'delegated', 'auto'];

/**
 * Resolve Gate 1 (product direction) and Gate 2 (build authorization) modes.
 * Each gate defaults to `human`; later layers (e.g. preset defaults, then the
 * operator's provisioning request) override earlier ones per gate. Invalid values
 * are ignored with a warning so a typo can never loosen a gate.
 */
export function normalizeStudioGates(...layers) {
  const gates = { gate1: 'human', gate2: 'human' };
  const warnings = [];
  for (const layer of layers) {
    if (!layer || typeof layer !== 'object') continue;
    for (const key of ['gate1', 'gate2']) {
      if (layer[key] === undefined) continue;
      if (STUDIO_GATE_MODES.includes(layer[key])) gates[key] = layer[key];
      else
        warnings.push(
          `Ignored invalid ${key} mode ${JSON.stringify(layer[key])}; kept "${gates[key]}".`,
        );
    }
  }
  return { ...gates, warnings };
}
