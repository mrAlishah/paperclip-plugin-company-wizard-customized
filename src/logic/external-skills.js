import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

// Vendored third-party skills live in templates/external-skills/<source>/ with a
// source.json that pins every file by sha256. Only pinned files are ever read.
const SAFE_NAME = /^[a-z0-9][a-z0-9-]*$/;

/** Heading that marks Company Wizard-managed external skill content in an installed SKILL.md. */
export const EXTERNAL_SKILL_MARKER = '## Paperclip integration (Company Wizard adapter)';

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

function frontmatterDescription(markdown) {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(markdown);
  const line = fm && /^description:\s*(.+)$/m.exec(fm[1]);
  return line ? line[1].trim().replace(/^(["'])(.*)\1$/, '$2') : '';
}

/**
 * Load one pinned external skill as SKILL.md markdown plus support files.
 * Throws on unsafe names, unknown skills, missing files or integrity mismatches;
 * callers skip the skill rather than provisioning unverified content.
 *
 * @returns {Promise<{ source: object, markdown: string, description: string,
 *   files: Array<{ path: string, content: string, executable: boolean }>, bundleHash: string }>}
 */
export async function loadExternalSkill(templatesDir, sourceName, skillName) {
  if (!SAFE_NAME.test(String(sourceName)) || !SAFE_NAME.test(String(skillName))) {
    throw new Error(`Invalid external skill reference "${sourceName}/${skillName}"`);
  }
  const sourceDir = join(templatesDir, 'external-skills', sourceName);
  let source;
  try {
    source = JSON.parse(await readFile(join(sourceDir, 'source.json'), 'utf-8'));
  } catch (err) {
    throw new Error(`External skill source "${sourceName}" is unavailable: ${err.message}`);
  }
  const pins = source?.files && typeof source.files === 'object' ? source.files : {};
  const prefix = `skills/${skillName}/`;
  const skillPaths = Object.keys(pins)
    .filter((p) => p.startsWith(prefix))
    .sort();
  if (!skillPaths.includes(`${prefix}SKILL.md`)) {
    throw new Error(`External skill "${sourceName}/${skillName}" is not pinned`);
  }
  if (!pins.LICENSE) throw new Error(`External skill source "${sourceName}" has no pinned LICENSE`);
  const licensePath = ['LICENSE'];
  // Only pinned paths may carry the executable bit; nothing is inferred from a suffix.
  const executable = new Set(Array.isArray(source.executable) ? source.executable : []);
  for (const rel of executable) {
    if (!pins[rel]) throw new Error(`Executable "${rel}" in "${sourceName}" is not pinned`);
  }

  const read = async (rel) => {
    if (/[\\\0]/.test(rel) || rel.split('/').some((part) => ['', '.', '..'].includes(part))) {
      throw new Error(`Invalid pinned path "${rel}"`);
    }
    const content = await readFile(join(sourceDir, rel), 'utf-8');
    if (sha256(content) !== pins[rel]) {
      throw new Error(`External skill file "${sourceName}/${rel}" failed integrity check`);
    }
    return content;
  };

  const upstream = await read(`${prefix}SKILL.md`);
  const files = [];
  for (const rel of [...skillPaths.filter((p) => p !== `${prefix}SKILL.md`), ...licensePath]) {
    const path = rel.startsWith(prefix) ? rel.slice(prefix.length) : rel;
    files.push({ path, content: await read(rel), executable: executable.has(rel) });
  }

  const bundleHash = sha256(
    [`${prefix}SKILL.md`, ...skillPaths.filter((p) => p !== `${prefix}SKILL.md`), ...licensePath]
      .map((rel) => `${rel}\0${pins[rel]}\0${executable.has(rel) ? 'x' : '-'}`)
      .join('\n'),
  );
  const markdown =
    `${upstream.trimEnd()}\n\n${EXTERNAL_SKILL_MARKER}\n\n` +
    `Pinned from \`${source.repository}\` v${source.version} (${source.license}; see the bundled LICENSE). ` +
    `Bundle sha256: \`${bundleHash}\`. The upstream text above is unmodified; this section adapts it to Paperclip.\n\n` +
    `- Paperclip is the only orchestrator. Task assignment, executionPolicy review stages, execution workspaces/worktrees, approvals, merge and deployment follow your assigned issue and the company docs, never this skill.\n` +
    `- References to Superpowers skills or workflows that are not installed for you (for example brainstorming, writing plans, subagent-driven development, git worktrees, finishing a branch) are background only. Do not emulate them, spawn parallel agents, or open extra branches or review loops.\n` +
    `- "Your human partner" means the issue's requester and assigned reviewers in Paperclip. Resolve technical disagreement on the issue with them; involve the board operator only through a first-class interaction or approval for product, scope, risk or budget decisions.\n` +
    `- The support files this skill references are installed next to this SKILL.md.\n`;

  return { source, markdown, description: frontmatterDescription(upstream), files, bundleHash };
}
