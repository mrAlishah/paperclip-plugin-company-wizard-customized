import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
// @ts-ignore plain JS assembler
import { assembleCompany } from '../src/logic/assemble.js';
// @ts-ignore plain JS loader
import { resolveProvisioningPolicy } from '../src/logic/provisioning-policy.js';
import { normalizeStudioGates, resolveEffectiveGates } from '../src/logic/studio-gates.js';

const templatesDir = resolve('templates');
const readJson = async (rel: string) => JSON.parse(await readFile(join(templatesDir, rel), 'utf-8'));

const APPROVED = { version: 'v1', approvedBy: 'Operator', approvedAt: '2026-11-01', confirmed: true };

async function assembleStudio(studioGates?: Record<string, string>, authority?: unknown) {
  const preset = await readJson('presets/studio/preset.meta.json');
  const outputDir = await mkdtemp(join(tmpdir(), 'studio-preset-'));
  const result = await assembleCompany({
    companyName: 'Studio',
    templatesDir,
    outputDir,
    moduleNames: preset.modules,
    extraRoleNames: preset.roles,
    provisioningPolicy: resolveProvisioningPolicy(preset),
    studioGates: resolveEffectiveGates(
      normalizeStudioGates(preset.studio.gates, studioGates),
      authority,
    ),
  });
  const read = (rel: string) => readFile(join(result.companyDir, rel), 'utf-8');
  return { preset, outputDir, result, read };
}

const section = (doc: string, heading: string) => {
  const start = doc.indexOf(`\n## ${heading}\n`);
  const next = doc.indexOf('\n## ', start + 1);
  return doc.slice(start, next === -1 ? undefined : next);
};

describe('idle bootstrap ownership', () => {
  it('records intended owners without assigning agents or the CEO in the studio bootstrap', async () => {
    const { outputDir, read } = await assembleStudio();
    try {
      const bootstrap = await read('BOOTSTRAP.md');
      const issues = section(bootstrap, 'Issues');
      expect(issues).not.toContain('**assigneeAgentId**');
      expect(issues).toContain('**intendedOwner**: "product-owner"');
      expect(issues).toContain('**intendedOwner**: "ux-researcher"');
      expect(issues).toContain('**assigneeUserId**: → board user');
      const policy = section(bootstrap, 'Idle Activation Policy');
      expect(policy).toContain('do not assign them to yourself or anyone');
      expect(policy).not.toContain('assign both to yourself');
      expect(policy).toContain('Intended owner: <role>');
      expect(policy).toContain('Pending hires do not block this bootstrap');
      expect(policy).toContain('mark this issue `done`');
    } finally {
      await rm(outputDir, { recursive: true, force: true });
    }
  });

  it('keeps direct agent assignment for presets without idle provisioning', async () => {
    const preset = await readJson('presets/fast/preset.meta.json');
    const outputDir = await mkdtemp(join(tmpdir(), 'non-idle-preset-'));
    try {
      const result = await assembleCompany({
        companyName: 'Fast',
        templatesDir,
        outputDir,
        moduleNames: preset.modules,
        extraRoleNames: preset.roles ?? [],
        provisioningPolicy: resolveProvisioningPolicy(preset),
      });
      const bootstrap = await readFile(join(result.companyDir, 'BOOTSTRAP.md'), 'utf-8');
      expect(section(bootstrap, 'Issues')).toContain('**assigneeAgentId**: →');
      expect(bootstrap).not.toContain('intendedOwner');
      expect(bootstrap).not.toContain('## Idle Activation Policy');
    } finally {
      await rm(outputDir, { recursive: true, force: true });
    }
  });
});

describe('studio preset', () => {
  it('provisions an idle company with human gates by default', async () => {
    const { outputDir, result, read } = await assembleStudio();
    try {
      const bootstrap = await read('BOOTSTRAP.md');
      expect(bootstrap).toContain('## Idle Activation Policy');
      expect(bootstrap).toContain('Routines were created **paused**');
      expect(bootstrap).toContain('CEO timer heartbeat is **disabled**');
      expect(bootstrap).toContain('Gate 1 (product direction, before UI/UX prototyping): **human**');
      expect(bootstrap).toContain('Gate 2 (build authorization, before production coding): **human**');
      expect(bootstrap).toContain('not platform-enforced');

      const issueSections = bootstrap.split('\n### ').slice(1);
      const agentIssues = result.initialIssues.filter((i: any) => i.assignTo !== 'user');
      expect(agentIssues.length).toBeGreaterThan(0);
      for (const issue of result.initialIssues) {
        const section = issueSections.find((s) => s.startsWith(`${issue.title}\n`));
        expect(section, issue.title).toBeTruthy();
        if (issue.assignTo === 'user') expect(section).not.toContain('- **status**:');
        else expect(section, issue.title).toContain('- **status**: backlog');
      }
      expect(result.initialIssues.some((i: any) => i.title === 'Submit a Studio request')).toBe(true);

      const gatesDoc = await read('docs/studio-gates.md');
      expect(gatesDoc).not.toMatch(/\{\{GATE[12]_MODE\}\}/);
      expect(gatesDoc).toMatch(/Gate 1 — Product direction .*\| `human` \|/);
      expect(gatesDoc).toMatch(/Gate 2 — Build authorization .*\| `human` \|/);
    } finally {
      await rm(outputDir, { recursive: true, force: true });
    }
  });

  it('configures Gate 1 and Gate 2 independently with an approved authority matrix', async () => {
    const { outputDir, read } = await assembleStudio({ gate1: 'delegated' }, APPROVED);
    try {
      const gatesDoc = await read('docs/studio-gates.md');
      expect(gatesDoc).toMatch(/Gate 1 — Product direction .*\| `delegated` \|/);
      expect(gatesDoc).toMatch(/Gate 2 — Build authorization .*\| `human` \|/);
      const matrix = await read('docs/authority-matrix.md');
      expect(matrix).toContain('| Status | approved |');
      expect(matrix).toContain('| Version | v1 |');
      expect(matrix).toContain('| Approved by | Operator |');
      expect(matrix).not.toMatch(/\{\{[A-Z0-9_]+\}\}/);
      expect(await read('BOOTSTRAP.md')).toContain('Authority matrix: approved v1 by Operator');
    } finally {
      await rm(outputDir, { recursive: true, force: true });
    }
  });

  it('fails closed to human when delegated/auto lack an approved authority matrix', async () => {
    const { outputDir, read } = await assembleStudio({ gate1: 'delegated', gate2: 'auto' });
    try {
      const gatesDoc = await read('docs/studio-gates.md');
      expect(gatesDoc).toMatch(/Gate 1 — Product direction .*\| `human` \|/);
      expect(gatesDoc).toMatch(/Gate 2 — Build authorization .*\| `human` \|/);
      expect(gatesDoc).toContain('Requested at provisioning: Gate 1 `delegated`, Gate 2 `auto`');
      expect(gatesDoc).not.toMatch(/\{\{[A-Z0-9_]+\}\}/);
      const matrix = await read('docs/authority-matrix.md');
      expect(matrix).toContain('| Status | draft — not approved |');
      expect(await read('BOOTSTRAP.md')).toContain('Authority matrix: draft, not approved');
    } finally {
      await rm(outputDir, { recursive: true, force: true });
    }
  });

  it('gives each Studio capability one owner and installs the Superpowers matrix', async () => {
    const { outputDir, result } = await assembleStudio();
    try {
      const owners = (slug: string) =>
        [...result.roleSkillSlugs.entries()]
          .filter(([, slugs]: [string, string[]]) => slugs.includes(slug))
          .map(([role]: [string, string[]]) => role);
      expect(owners('studio-orchestration')).toEqual(['ceo']);
      expect(owners('studio-technical-design')).toEqual(['cto']);
      expect(owners('studio-product-definition')).toEqual(['product-owner']);
      expect(owners('studio-prototyping')).toEqual(['ui-designer']);
      expect(owners('test-driven-development')).toEqual(['engineer']);
      expect(owners('receiving-code-review').sort()).toEqual(['devops', 'engineer']);
      expect(owners('verification-before-completion').sort()).toEqual(
        ['code-reviewer', 'devops', 'engineer', 'qa', 'security-engineer'].sort(),
      );
      expect(owners('systematic-debugging').sort()).toEqual(['devops', 'engineer', 'qa']);
    } finally {
      await rm(outputDir, { recursive: true, force: true });
    }
  });
});

async function collectFiles(dir: string, base = ''): Promise<Array<[string, string]>> {
  const out: Array<[string, string]> = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (entry.name !== '.git') out.push(...(await collectFiles(join(dir, entry.name), rel)));
    } else if (/\.(md|json)$/.test(entry.name)) {
      out.push([rel, await readFile(join(dir, entry.name), 'utf-8')]);
    }
  }
  return out;
}

// Mandatory language or translation directives: named languages, bilingual output, locale ids, Persian script.
const LANGUAGE_DIRECTIVE = /persian|farsi|bilingual|\benglish\b|\bfa-IR\b|[؀-ۿ]/i;

describe('studio language neutrality', () => {
  it('generates no mandatory output language or translation requirement', async () => {
    const { outputDir, result } = await assembleStudio();
    try {
      const files = await collectFiles(result.companyDir);
      expect(files.length).toBeGreaterThan(20);
      const offending = [
        ...files.filter(([, text]) => LANGUAGE_DIRECTIVE.test(text)).map(([rel]) => rel),
        ...result.companySkills
          .filter((skill: { markdown: string; files?: Array<{ content: string }> }) =>
            [skill.markdown, ...(skill.files ?? []).map((f) => f.content)].some((t) =>
              LANGUAGE_DIRECTIVE.test(t),
            ),
          )
          .map((skill: { slug: string }) => `skill:${skill.slug}`),
      ];
      expect(offending).toEqual([]);
      // The executive decision brief itself is kept, without a language.
      const orchestration = result.companySkills.find(
        (skill: { slug: string }) => skill.slug === 'studio-orchestration',
      ).markdown;
      expect(orchestration).toContain('executive decision brief');
    } finally {
      await rm(outputDir, { recursive: true, force: true });
    }
  });
});

describe('studio specialist delegation', () => {
  const skill = (name: string) =>
    readFile(join(templatesDir, 'modules/studio-workflows/skills', `${name}.md`), 'utf-8');

  it('makes the CEO orchestrate, never substitute, and stop when an owner is unavailable', async () => {
    const text = await skill('studio-orchestration');
    // Normal delegation and review.
    expect(text).toContain('Assign each phase issue to its listed owner');
    expect(text).toContain("Never write another role's phase deliverable yourself");
    expect(text).toContain('return it to its owner on the same phase issue');
    // Unavailable specialist and failed hand-off: stop and escalate, no reassignment.
    expect(text).toMatch(/not hired, is pending approval, paused or otherwise cannot be assigned/);
    expect(text).toContain('ends blocked or without its deliverable, stop the workflow at that phase');
    expect(text).toContain('Do not reassign the phase to yourself or to another role');
    // Substitution only with explicit, recorded operator approval.
    expect(text).toContain('only when the operator explicitly approves that substitution');
    // Human Gate 1 boundary: packet only from owners' deliverables, then wait for the operator.
    expect(text).toContain('Prepare the packet only from deliverables the phase owners produced');
    expect(text).toMatch(/`human` mode: request a first-class Paperclip approval or interaction from the board operator, then end the run/);
    const workflows = await readFile(
      join(templatesDir, 'modules/studio-workflows/docs/studio-workflows.md'),
      'utf-8',
    );
    expect(workflows).not.toMatch(/falls back along the capability owner chain/);
    expect(workflows).toContain("only with the operator's explicit, recorded approval");
  });

  it('makes each specialist report a blocked phase instead of handing off partial work', async () => {
    for (const name of ['studio-product-definition', 'studio-technical-design', 'studio-prototyping']) {
      expect(await skill(name), name).toContain('do not hand off partial work as done');
    }
  });

  it('lets a substitute skill holder act only after recorded operator approval', async () => {
    const preset = await readJson('presets/studio/preset.meta.json');
    const outputDir = await mkdtemp(join(tmpdir(), 'studio-no-specialists-'));
    try {
      const result = await assembleCompany({
        companyName: 'Studio Without Specialists',
        templatesDir,
        outputDir,
        moduleNames: preset.modules,
        extraRoleNames: preset.roles.filter(
          (role: string) => !['product-owner', 'cto', 'ui-designer'].includes(role),
        ),
        provisioningPolicy: resolveProvisioningPolicy(preset),
        studioGates: resolveEffectiveGates(normalizeStudioGates(preset.studio.gates), null),
      });
      // The capability still resolves (every capability keeps an owner), but its
      // instructions forbid starting the phase without the operator's recorded approval.
      for (const slug of ['studio-product-definition', 'studio-technical-design', 'studio-prototyping']) {
        const installed = result.companySkills.find((skill: { slug: string }) => skill.slug === slug);
        expect(installed, slug).toBeTruthy();
        expect(installed.markdown, slug).toContain(
          'work on it only after the operator has explicitly approved the substitution',
        );
      }
    } finally {
      await rm(outputDir, { recursive: true, force: true });
    }
  });
});

describe('studio workflow ownership tables', () => {
  it('assigns exactly one present role per phase and gates production work behind Gate 2', async () => {
    const preset = await readJson('presets/studio/preset.meta.json');
    const roles = new Set(['ceo', ...preset.roles]);
    const doc = await readFile(
      join(templatesDir, 'modules/studio-workflows/docs/studio-workflows.md'),
      'utf-8',
    );
    const workflows = doc.split('\n## Workflow ').slice(1);
    expect(workflows).toHaveLength(3);
    for (const workflow of workflows) {
      const rows = workflow
        .split('\n')
        .filter((line) => /^\| \d+ \|/.test(line))
        .map((line) => line.split('|').map((cell) => cell.trim()));
      expect(rows.length, workflow.slice(0, 40)).toBeGreaterThan(5);
      const phases = rows.map(([, n, phase, owner, , handoff]) => ({ n, phase, owner, handoff }));
      for (const { phase, owner, handoff } of phases) {
        const ownerRoles = owner.match(/`([a-z-]+)`/g) ?? [];
        expect(ownerRoles, phase).toHaveLength(1);
        expect(roles.has(String(ownerRoles[0]).slice(1, -1)), `${phase}: ${owner}`).toBe(true);
        const target = handoff.replace(/`/g, '');
        expect(target === 'operator' || roles.has(target), `${phase} → ${handoff}`).toBe(true);
      }
      const gate2 = phases.findIndex((p) => p.phase.startsWith('Gate 2'));
      const firstCode = phases.findIndex((p) => p.owner === '`engineer`' && /implement|increments/i.test(p.phase));
      expect(gate2, 'Gate 2 present').toBeGreaterThan(-1);
      expect(firstCode).toBeGreaterThan(gate2);
    }
    const wf1 = workflows[0];
    expect(wf1.indexOf('Gate 1')).toBeLessThan(wf1.indexOf('interactive prototype'));
  });
});

describe('existing presets are unchanged by Studio additions', () => {
  it('keeps provisioning, studio gates and new modules out of every other preset', async () => {
    for (const name of await readdir(join(templatesDir, 'presets'))) {
      if (name === 'studio') continue;
      const preset = await readJson(`presets/${name}/preset.meta.json`);
      expect(preset, name).not.toHaveProperty('provisioning');
      expect(preset, name).not.toHaveProperty('studio');
      expect(preset.modules, name).not.toContain('studio-workflows');
      expect(preset.modules, name).not.toContain('superpowers-engineering');
    }
  });
});
