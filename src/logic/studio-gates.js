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

const GATE_LABELS = { gate1: 'Gate 1 (product direction)', gate2: 'Gate 2 (build authorization)' };
// Operator-entered text is written into company docs; keep it to one plain line.
const plain = (value, max) =>
  String(value ?? '')
    .replace(/[\r\n|`<>]/g, ' ')
    .trim()
    .slice(0, max);

/**
 * Check the operator's approval of the authority matrix supplied at provisioning.
 * All fields are required; the date must be a real calendar day, not in the future.
 */
export function validateAuthorityApproval(authority, now = new Date()) {
  if (!authority || typeof authority !== 'object') {
    return { valid: false, reason: 'no operator-approved authority matrix was supplied' };
  }
  const version = plain(authority.version, 32);
  const approvedBy = plain(authority.approvedBy, 120);
  const approvedAt = plain(authority.approvedAt, 10);
  if (authority.confirmed !== true)
    return { valid: false, reason: 'the operator did not confirm the authority matrix' };
  if (!/^[A-Za-z0-9][\w.-]{0,31}$/.test(version))
    return { valid: false, reason: 'the authority matrix version is missing or invalid' };
  if (!approvedBy) return { valid: false, reason: 'the approving operator is missing' };
  const day = /^\d{4}-\d{2}-\d{2}$/.test(approvedAt) ? new Date(`${approvedAt}T00:00:00Z`) : null;
  if (!day || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== approvedAt)
    return { valid: false, reason: 'the approval date is missing or invalid' };
  if (day.getTime() > now.getTime())
    return { valid: false, reason: 'the approval date is in the future' };
  return { valid: true, authority: { version, approvedBy, approvedAt } };
}

/**
 * Effective gate modes: `delegated` and `auto` apply only with a valid operator
 * approval of the authority matrix; otherwise each such gate fails closed to `human`.
 */
export function resolveEffectiveGates(requested, authority, now = new Date()) {
  const base = normalizeStudioGates(requested);
  const approval = validateAuthorityApproval(authority, now);
  const warnings = [...(requested?.warnings ?? base.warnings)];
  const effective = {};
  for (const key of ['gate1', 'gate2']) {
    if (base[key] !== 'human' && !approval.valid) {
      effective[key] = 'human';
      warnings.push(
        `${GATE_LABELS[key]} requested "${base[key]}" but ${approval.reason}; it falls back to "human".`,
      );
    } else effective[key] = base[key];
  }
  return {
    ...effective,
    requested: { gate1: base.gate1, gate2: base.gate2 },
    authority: approval.valid ? approval.authority : null,
    warnings,
  };
}

const MANAGED_BLOCK = /<!-- wizard-managed:([a-z0-9-]+) -->[\s\S]*?<!-- \/wizard-managed:\1 -->/g;

/**
 * Refresh the Wizard-managed blocks inside an operator-edited file from freshly
 * generated content, keeping every edit outside the blocks. A managed block the
 * operator deleted is re-inserted below the title, so gate state is never stale
 * or missing in a provisioned file.
 */
export function syncManagedBlocks(edited, generated) {
  if (typeof edited !== 'string' || typeof generated !== 'string') return edited;
  const fresh = new Map([...generated.matchAll(MANAGED_BLOCK)].map((m) => [m[1], m[0]]));
  if (fresh.size === 0) return edited;
  const seen = new Set();
  let out = edited.replace(MANAGED_BLOCK, (block, id) => {
    seen.add(id);
    return fresh.get(id) ?? block;
  });
  const missing = [...fresh].filter(([id]) => !seen.has(id)).map(([, block]) => block);
  if (missing.length > 0) {
    const insert = `${missing.join('\n\n')}\n\n`;
    const title = /^# .*\n+/.exec(out);
    out = title
      ? out.slice(0, title[0].length) + insert + out.slice(title[0].length)
      : insert + out;
  }
  return out;
}
