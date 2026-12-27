import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-ignore — plain JS logic modules
import { assembleCompany } from '../src/logic/assemble.js';
// @ts-ignore
import {
  collectPresetBootstrapData,
  loadModules,
  loadPresets,
  resolveEffectiveModules,
} from '../src/logic/load-templates.js';
// @ts-ignore
import { EXTERNAL_SKILL_MARKER } from '../src/logic/external-skills.js';
// @ts-ignore
import { resolveProvisioningDefaults } from '../src/logic/provisioning-defaults.js';

const templatesDir = resolve('templates');
const [presets, modules] = await Promise.all([
  loadPresets(templatesDir),
  loadModules(templatesDir),
]);
const studio = presets.find((p: any) => p.name === 'studio');

const EXPECTED: Record<string, string[]> = {
  'test-driven-development': ['engineer'],
  'systematic-debugging': ['devops', 'engineer', 'qa'],
  'verification-before-completion': [
    'code-reviewer',
    'devops',
    'engineer',
    'qa',
    'security-engineer',
  ],
  'receiving-code-review': ['devops', 'engineer'],
};

async function assemble(roles: string[] = studio.roles) {
  const outputDir = await mkdtemp(join(tmpdir(), 'superpowers-'));
  const moduleNames = resolveEffectiveModules(studio, modules, []);
  const seed = collectPresetBootstrapData(studio);
  const result = await assembleCompany({
    companyName: 'Studio',
    templatesDir,
    outputDir,
    moduleNames,
    extraRoleNames: roles,
    presetIssues: seed.issues,
    presetRoutines: seed.routines,
    presetLabels: seed.labels,
    skipModuleIssues: resolveProvisioningDefaults(studio).skipModuleIssues,
  });
  return { outputDir, result };
}

describe('superpowers-engineering in the studio preset', () => {
  it('is part of the preset and pins a verified bundle', () => {
    expect(studio.modules).toContain('superpowers-engineering');
    const out = execFileSync('node', ['scripts/vendor-superpowers.mjs', 'verify'], {
      encoding: 'utf8',
    });
    expect(out).toMatch(/matches 11 pinned files/);
  });

  it('assigns exactly the four skills to exactly the intended roles', async () => {
    const { outputDir, result } = await assemble();
    try {
      const have: Record<string, string[]> = {};
      for (const [role, slugs] of result.roleSkillSlugs as Map<string, string[]>)
        for (const slug of slugs) if (slug in EXPECTED) (have[slug] ??= []).push(role);
      for (const k of Object.keys(have)) have[k].sort();
      expect(have).toEqual(EXPECTED);
      const all = (result.companySkills as any[]).map((s) => s.slug);
      for (const forbidden of [
        'brainstorming',
        'writing-plans',
        'subagent-driven-development',
        'using-git-worktrees',
        'finishing-a-development-branch',
        'requesting-code-review',
      ])
        expect(all).not.toContain(forbidden);
      expect(new Set(all).size).toBe(all.length);
    } finally {
      await rm(outputDir, { recursive: true, force: true });
    }
  });

  it('keeps every skill subordinate to Paperclip and carries support files and provenance', async () => {
    const { outputDir, result } = await assemble();
    try {
      for (const slug of Object.keys(EXPECTED)) {
        const skill = (result.companySkills as any[]).find((s) => s.slug === slug);
        expect(skill.external).toBe(true);
        expect(skill.markdown).toContain(EXTERNAL_SKILL_MARKER);
        expect(skill.markdown).toContain('Paperclip is the only orchestrator');
        expect(skill.markdown).toMatch(/Bundle sha256: `[0-9a-f]{64}`/);
        expect(skill.files.map((f: any) => f.path)).toContain('LICENSE');
      }
      const debugging = (result.companySkills as any[]).find(
        (s) => s.slug === 'systematic-debugging',
      );
      expect(debugging.files.filter((f: any) => f.executable).map((f: any) => f.path)).toEqual([
        'find-polluter.sh',
      ]);
      expect(debugging.files.length).toBe(6);
    } finally {
      await rm(outputDir, { recursive: true, force: true });
    }
  });

  it('only gives a skill to roles that are present', async () => {
    const { outputDir, result } = await assemble(['qa']);
    try {
      const have = new Map<string, string[]>(result.roleSkillSlugs);
      expect((have.get('qa') ?? []).filter((s) => s in EXPECTED).sort()).toEqual([
        'systematic-debugging',
        'verification-before-completion',
      ]);
      expect(have.get('engineer')).toBeUndefined();
    } finally {
      await rm(outputDir, { recursive: true, force: true });
    }
  });

  it('refuses to assemble when a pinned file no longer matches', async () => {
    const { cp, writeFile } = await import('node:fs/promises');
    const dir = await mkdtemp(join(tmpdir(), 'superpowers-tamper-'));
    try {
      await cp(templatesDir, join(dir, 'templates'), { recursive: true });
      await writeFile(
        join(
          dir,
          'templates',
          'external-skills',
          'superpowers',
          'skills',
          'test-driven-development',
          'SKILL.md',
        ),
        'tampered\n',
      );
      await expect(
        assembleCompany({
          companyName: 'X',
          templatesDir: join(dir, 'templates'),
          outputDir: join(dir, 'out'),
          moduleNames: ['superpowers-engineering'],
          extraRoleNames: ['engineer'],
        }),
      ).rejects.toThrow(/failed verification/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('records the exact upstream version and commit', async () => {
    const source = JSON.parse(
      await readFile(join(templatesDir, 'external-skills', 'superpowers', 'source.json'), 'utf8'),
    );
    expect(source.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(source.upstreamCommit).toMatch(/^[0-9a-f]{40}$/);
    expect(source.license).toBe('MIT');
  });
});
