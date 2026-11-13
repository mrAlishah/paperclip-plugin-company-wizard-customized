import { createHash } from 'node:crypto';
import { resolveEffectiveGates, validateAuthorityApproval } from './studio-gates.js';

/**
 * Studio state saved as an issue document on Board Operations. Paperclip's
 * company export carries issue documents but not the company `docs/` folder,
 * so this document is how gate settings, approval evidence and the governance
 * documents survive an export/import round trip.
 */
export const STUDIO_STATE_DOCUMENT_KEY = 'company-wizard-studio';
export const STUDIO_STATE_FORMAT = 'company-wizard-studio/1';
const MATRIX = 'docs/authority-matrix.md';
const DOC_PATH = /^docs\/[A-Za-z0-9][\w.-]*\.md$/;

export const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex');

/**
 * @param {{ requested: object, authority: object|null }} gates resolveEffectiveGates() result of the run
 * @param {Record<string,string>} docs provisioned `docs/*.md` contents keyed by relative path
 * @param {string} [companyId] the company whose operator approval this state records
 */
export function buildStudioState(gates, docs, companyId) {
  const files = {};
  for (const [path, content] of Object.entries(docs).sort(([a], [b]) => a.localeCompare(b))) {
    if (DOC_PATH.test(path)) files[path] = { sha256: sha256(content), content };
  }
  return {
    format: STUDIO_STATE_FORMAT,
    ...(companyId ? { companyId } : {}),
    requested: { gate1: gates.requested.gate1, gate2: gates.requested.gate2 },
    // The approval is bound to the exact matrix text that was provisioned with it.
    authority:
      gates.authority && files[MATRIX]
        ? { ...gates.authority, matrixSha256: files[MATRIX].sha256 }
        : null,
    files,
  };
}

// Paperclip rewrites escaped "\\n" in markdown document bodies into real newlines,
// which corrupts embedded JSON, so the state travels as base64 in a fenced block.
export function encodeStudioState(state) {
  const b64 = Buffer.from(JSON.stringify(state), 'utf8').toString('base64');
  return `Company Wizard Studio state (base64 JSON). Restored by the Wizard's "Update existing company"; do not edit.\n\n\`\`\`text\n${b64.match(/.{1,76}/g).join('\n')}\n\`\`\`\n`;
}

function decodeStudioState(body) {
  const block = /\`\`\`text\n([A-Za-z0-9+/=\s]+)\`\`\`/.exec(String(body));
  if (!block) return null;
  try {
    return JSON.parse(Buffer.from(block[1].replace(/\s/g, ''), 'base64').toString('utf8'));
  } catch {
    return null;
  }
}

/**
 * Validates a saved state before it is offered for restore. Files whose checksum
 * does not match are dropped. Approval evidence is kept only when it is complete,
 * still matches the restored matrix, and was recorded for `companyId` itself; an
 * approval from another company (an import) or from a state without a company is
 * returned as `historicalAuthority` only, and every gate restores as human.
 * Returns null when there is no usable saved state.
 */
export function restoreStudioState(raw, now = new Date(), companyId = null) {
  const state = typeof raw === 'string' ? decodeStudioState(raw) : raw;
  if (!state || state.format !== STUDIO_STATE_FORMAT || typeof state.files !== 'object')
    return null;

  const warnings = [];
  const files = {};
  for (const [path, entry] of Object.entries(state.files ?? {})) {
    if (!DOC_PATH.test(path) || typeof entry?.content !== 'string') {
      warnings.push(`Ignored saved entry "${path}": not a company document.`);
    } else if (sha256(entry.content) !== entry.sha256) {
      warnings.push(`${path} failed its checksum and was not restored.`);
    } else files[path] = entry.content;
  }

  let authority = null;
  let historicalAuthority = null;
  const saved = state.authority;
  if (saved) {
    const approval = validateAuthorityApproval({ ...saved, confirmed: true }, now);
    if (!approval.valid) {
      warnings.push(`Saved authority approval is not usable (${approval.reason}).`);
    } else if (!files[MATRIX] || sha256(files[MATRIX]) !== saved.matrixSha256) {
      warnings.push(
        `Saved authority approval ${approval.authority.version} does not match the saved authority matrix.`,
      );
    } else if (!companyId || state.companyId !== companyId) {
      // An operator approves authority for one company. A copy is evidence, not authorization.
      historicalAuthority = { ...approval.authority, companyId: state.companyId ?? null };
      warnings.push(
        `Saved authority approval ${approval.authority.version} (${approval.authority.approvedBy}, ${approval.authority.approvedAt}) was recorded for ${state.companyId ? `company ${state.companyId}` : 'an unidentified company'}, not this one. It is kept as a historical record only; approve the authority matrix for this company before delegated or auto gates take effect.`,
      );
    } else authority = { ...approval.authority, confirmed: true };
  }

  const gates = resolveEffectiveGates(state.requested, authority, now);
  if (!authority && (gates.requested.gate1 !== 'human' || gates.requested.gate2 !== 'human')) {
    warnings.push(
      'Without valid approval evidence for this company, delegated/auto gates restore as human.',
    );
  }
  return {
    gates: { gate1: gates.gate1, gate2: gates.gate2 },
    authority,
    historicalAuthority,
    files,
    warnings,
  };
}
