import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-ignore — plain JS logic modules
import { assembleCompany } from '../src/logic/assemble.js';
// @ts-ignore — plain JS logic modules
import {
  collectGoals,
  collectPresetBootstrapData,
  loadModules,
  loadPresets,
  loadRoles,
  resolveEffectiveModules,
} from '../src/logic/load-templates.js';
// @ts-ignore — plain JS logic modules
import { resolveCapabilities } from '../src/logic/resolve.js';
// @ts-ignore — plain JS logic modules
import { resolveProvisioningDefaults } from '../src/logic/provisioning-defaults.js';

const templatesDir = resolve('templates');
const [presets, modules, roles] = await Promise.all([
  loadPresets(templatesDir),
  loadModules(templatesDir),
  loadRoles(templatesDir),
]);
const studio = presets.find((p: any) => p.name === 'studio');

const STUDIO_ROLES = [
  'ceo',
  'cto',
  'code-reviewer',
  'devops',
  'engineer',
  'market-researcher',
  'product-owner',
  'qa',
  'security-engineer',
  'studio-navigator',
  'technical-writer',
  'ui-designer',
  'ux-researcher',
];

async function assembleStudio(extra: { skipModuleIssues?: boolean } = {}) {
  const outputDir = await mkdtemp(join(tmpdir(), 'studio-template-'));
  const moduleNames = resolveEffectiveModules(studio, modules, []);
  const seed = collectPresetBootstrapData(studio);
  const result = await assembleCompany({
    companyName: 'Studio',
    templatesDir,
    outputDir,
    moduleNames,
    extraRoleNames: studio.roles,
    inlineGoals: collectGoals(studio, modules, new Set(moduleNames)),
    presetIssues: seed.issues,
    presetRoutines: seed.routines,
    presetLabels: seed.labels,
    skipModuleIssues: resolveProvisioningDefaults(studio).skipModuleIssues,
    ...extra,
  });
  return { outputDir, moduleNames, result };
}

describe('studio preset', () => {
  it('declares the studio version and the idle posture', () => {
    expect(studio.version).toBe('0.3.0');
    expect(resolveProvisioningDefaults(studio)).toMatchObject({
      idle: true,
      routineStatus: 'paused',
      ceoHeartbeatEnabled: false,
      permissionBypass: false,
      skipModuleIssues: true,
    });
  });

  it('provisions exactly the studio roles', async () => {
    const { outputDir, result } = await assembleStudio();
    try {
      expect([...result.allRoles].sort()).toEqual([...STUDIO_ROLES].sort());
      for (const role of STUDIO_ROLES) expect(roles.some((r: any) => r.name === role)).toBe(true);
    } finally {
      await rm(outputDir, { recursive: true, force: true });
    }
  });

  it('assembles without an existing repository and queues no module issues', async () => {
    const { outputDir, result } = await assembleStudio();
    try {
      expect(result.initialIssues).toEqual([]);
      const bootstrap = await readFile(join(result.companyDir, 'BOOTSTRAP.md'), 'utf-8');
      expect(bootstrap).not.toMatch(/Prepare GitHub repository/);
    } finally {
      await rm(outputDir, { recursive: true, force: true });
    }
  });

  it('keeps module issues for non-idle assembly of the same modules', async () => {
    const { outputDir, result } = await assembleStudio({ skipModuleIssues: false });
    try {
      expect(result.initialIssues.length).toBeGreaterThan(0);
    } finally {
      await rm(outputDir, { recursive: true, force: true });
    }
  });

  it('makes market-researcher the primary owner of market analysis and competitive intel', async () => {
    const { outputDir, moduleNames, result } = await assembleStudio();
    try {
      const active = modules.filter((m: any) => moduleNames.includes(m.name));
      const resolved = resolveCapabilities(
        active,
        active.map((m: any) => m.name),
        result.allRoles,
      );
      const primary = (skill: string) => resolved.find((c: any) => c.skill === skill)?.primary;
      expect(primary('market-analysis')).toBe('market-researcher');
      expect(primary('competitive-tracking')).toBe('market-researcher');
      expect(primary('studio-request-triage')).toBe('ceo');
    } finally {
      await rm(outputDir, { recursive: true, force: true });
    }
  });

  it('keeps the studio workflow and authority docs reachable and the matrix unapproved', async () => {
    const { outputDir, result } = await assembleStudio();
    try {
      const docs = await readdir(join(result.companyDir, 'docs'));
      expect(docs).toEqual(
        expect.arrayContaining(['studio-workflow.md', 'studio-authority-matrix.md']),
      );
      const matrix = await readFile(
        join(result.companyDir, 'docs', 'studio-authority-matrix.md'),
        'utf-8',
      );
      expect(matrix).toContain('Version: 1');
      expect(matrix).toContain('not approved by an operator');
    } finally {
      await rm(outputDir, { recursive: true, force: true });
    }
  });

  it('keeps the process rules inside the portable CEO skill, not only in company docs', async () => {
    const skill = await readFile(
      join(templatesDir, 'modules', 'studio-workflow', 'skills', 'studio-request-triage.md'),
      'utf-8',
    );
    for (const phrase of [
      'not approved by an operator',
      'Delegated and automatic gates are restricted',
      'Delivery does not exist until the operator approves Gate 2',
      'not a security boundary',
      'A brief is not an approval',
    ])
      expect(skill).toContain(phrase);
  });

  it('studio template content is language-neutral and contains no secrets', async () => {
    const files = (await readdir(join(templatesDir, 'modules', 'studio-workflow'), {
      recursive: true,
    })) as string[];
    for (const file of files.filter((f) => f.endsWith('.md') || f.endsWith('.json'))) {
      const text = await readFile(join(templatesDir, 'modules', 'studio-workflow', file), 'utf-8');
      expect(text, file).not.toMatch(/api[_-]?key|password|secret|token/i);
      expect(text, file).not.toMatch(/respond (only )?in (english|persian)|always write in/i);
    }
  });
});
