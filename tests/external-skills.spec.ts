import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, expect, it, vi } from 'vitest';
// @ts-ignore plain JS assembler
import { assembleCompany } from '../src/logic/assemble.js';
import { provisionCompanySkills } from '../src/worker.js';

const FILES = [
  { path: 'helper.md', content: '# helper\n', executable: false },
  { path: 'tool.sh', content: 'echo hi\n', executable: true },
];
const SKILL = {
  slug: 'systematic-debugging',
  name: 'Systematic Debugging',
  description: 'debug',
  markdown: '---\nname: systematic-debugging\ndescription: debug\n---\n\n# body\n',
  files: FILES,
};

describe('multi-file Company Skill provisioning', () => {
  it('writes every support file after creating a skill, preserving the executable bit', async () => {
    const client = {
      listCompanySkills: vi.fn().mockResolvedValue([]),
      createCompanySkill: vi
        .fn()
        .mockResolvedValue({ id: 'sk-1', key: 'company/co/systematic-debugging' }),
      updateCompanySkillFile: vi.fn().mockResolvedValue({}),
    };
    const keys = await provisionCompanySkills(client, 'co', [SKILL], vi.fn());
    expect(keys.get('systematic-debugging')).toBe('company/co/systematic-debugging');
    expect(client.updateCompanySkillFile.mock.calls.map(([, id, body]) => [id, body])).toEqual([
      ['sk-1', { path: 'helper.md', content: '# helper\n', executable: false }],
      ['sk-1', { path: 'tool.sh', content: 'echo hi\n', executable: true }],
    ]);
  });

  const existing = {
    id: 'sk-1',
    key: 'company/co/systematic-debugging',
    slug: 'systematic-debugging',
    name: 'systematic-debugging',
    description: 'debug',
    metadata: { sourceKind: 'managed_local' },
    editable: true,
  };

  it('repairs only missing support files when SKILL.md is current', async () => {
    const client = {
      listCompanySkills: vi.fn().mockResolvedValue([{ ...existing, markdown: SKILL.markdown }]),
      getCompanySkill: vi.fn().mockResolvedValue({
        markdown: SKILL.markdown,
        fileInventory: [{ path: 'SKILL.md' }, { path: 'helper.md' }],
      }),
      updateCompanySkillFile: vi.fn().mockResolvedValue({}),
      updateCompanySkill: vi.fn().mockResolvedValue({}),
    };
    await provisionCompanySkills(client, 'co', [SKILL], vi.fn());
    expect(client.updateCompanySkillFile.mock.calls.map(([, , body]) => body.path)).toEqual([
      'tool.sh',
    ]);
  });

  it('rewrites all support files before SKILL.md when the bundle changed', async () => {
    const client = {
      listCompanySkills: vi.fn().mockResolvedValue([{ ...existing, markdown: 'old' }]),
      getCompanySkill: vi.fn().mockResolvedValue({
        markdown: 'old',
        fileInventory: [{ path: 'SKILL.md' }, { path: 'helper.md' }, { path: 'tool.sh' }],
      }),
      updateCompanySkillFile: vi.fn().mockResolvedValue({}),
      updateCompanySkill: vi.fn().mockResolvedValue({}),
    };
    await provisionCompanySkills(client, 'co', [SKILL], vi.fn());
    expect(client.updateCompanySkillFile.mock.calls.map(([, , body]) => body.path)).toEqual([
      'helper.md',
      'tool.sh',
      'SKILL.md',
    ]);
  });

  it('leaves single-file skills on the legacy path without readback', async () => {
    const client = {
      listCompanySkills: vi.fn().mockResolvedValue([]),
      createCompanySkill: vi.fn().mockResolvedValue({ id: 'sk-2', key: 'company/co/ci-cd' }),
      updateCompanySkillFile: vi.fn(),
      getCompanySkill: vi.fn(),
    };
    await provisionCompanySkills(
      client,
      'co',
      [{ slug: 'ci-cd', name: 'CI/CD', markdown: '# ci\n' }],
      vi.fn(),
    );
    expect(client.updateCompanySkillFile).not.toHaveBeenCalled();
    expect(client.getCompanySkill).not.toHaveBeenCalled();
  });
});

async function externalTemplates(roles: string[]) {
  const dir = await mkdtemp(join(tmpdir(), 'external-skill-assembly-'));
  const templatesDir = join(dir, 'templates');
  for (const role of ['ceo', 'engineer', 'qa', 'code-reviewer']) {
    await mkdir(join(templatesDir, 'roles', role), { recursive: true });
    await writeFile(
      join(templatesDir, 'roles', role, 'role.meta.json'),
      JSON.stringify({ name: role, base: role === 'ceo' }),
    );
    await writeFile(join(templatesDir, 'roles', role, 'AGENTS.md'), `# ${role}\n`);
  }
  await mkdir(join(templatesDir, 'modules', 'ext'), { recursive: true });
  await writeFile(
    join(templatesDir, 'modules', 'ext', 'module.meta.json'),
    JSON.stringify({
      name: 'ext',
      externalSkills: [
        { source: 'superpowers', skill: 'systematic-debugging', roles: ['engineer', 'qa'] },
        { source: 'superpowers', skill: 'receiving-code-review', roles: ['code-reviewer'] },
      ],
    }),
  );
  await cp(resolve('templates/external-skills'), join(templatesDir, 'external-skills'), {
    recursive: true,
  });
  const outputDir = join(dir, 'out');
  const progress: string[] = [];
  const result = await assembleCompany({
    companyName: 'Ext',
    templatesDir,
    outputDir,
    moduleNames: ['ext'],
    extraRoleNames: roles,
    onProgress: (line: string) => progress.push(line),
  });
  return { dir, templatesDir, result, progress };
}

describe('external skill assembly', () => {
  it('assigns a pinned skill once, to present listed roles only, with support files', async () => {
    const { dir, result, progress } = await externalTemplates(['engineer']);
    try {
      const skills = result.companySkills.filter((s: any) => s.slug === 'systematic-debugging');
      expect(skills).toHaveLength(1);
      expect(skills[0].files.map((f: any) => f.path)).toContain('root-cause-tracing.md');
      expect(skills[0].markdown).toContain('## Paperclip integration');
      expect(skills[0].markdown).toContain('## Runtime scope and document locations');
      expect(result.roleSkillSlugs.get('engineer')).toContain('systematic-debugging');
      expect(result.roleSkillSlugs.get('qa')).toBeUndefined();
      expect(result.roleSkillSlugs.get('ceo') ?? []).not.toContain('systematic-debugging');
      expect(result.companySkills.some((s: any) => s.slug === 'receiving-code-review')).toBe(
        false,
      );
      expect(progress).toContain('○ external skill superpowers/receiving-code-review (no listed role present)');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('skips a tampered pinned skill instead of provisioning it', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'external-skill-tamper-'));
    try {
      const templatesDir = join(dir, 'templates');
      await cp(resolve('templates/external-skills'), join(templatesDir, 'external-skills'), {
        recursive: true,
      });
      await writeFile(
        join(templatesDir, 'external-skills/superpowers/skills/systematic-debugging/defense-in-depth.md'),
        'tampered',
      );
      for (const role of ['ceo', 'engineer']) {
        await mkdir(join(templatesDir, 'roles', role), { recursive: true });
        await writeFile(
          join(templatesDir, 'roles', role, 'role.meta.json'),
          JSON.stringify({ name: role, base: role === 'ceo' }),
        );
        await writeFile(join(templatesDir, 'roles', role, 'AGENTS.md'), `# ${role}\n`);
      }
      await mkdir(join(templatesDir, 'modules', 'ext'), { recursive: true });
      await writeFile(
        join(templatesDir, 'modules', 'ext', 'module.meta.json'),
        JSON.stringify({
          name: 'ext',
          externalSkills: [
            { source: 'superpowers', skill: 'systematic-debugging', roles: ['engineer'] },
          ],
        }),
      );
      const progress: string[] = [];
      const result = await assembleCompany({
        companyName: 'Tamper',
        templatesDir,
        outputDir: join(dir, 'out'),
        moduleNames: ['ext'],
        extraRoleNames: ['engineer'],
        onProgress: (line: string) => progress.push(line),
      });
      expect(result.companySkills.some((s: any) => s.slug === 'systematic-debugging')).toBe(false);
      expect(progress.some((l) => /integrity/.test(l))).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('shipped external skill contract', () => {
  it('references only catalog roles and pinned, integrity-checked skills', async () => {
    // @ts-ignore plain JS catalog loader
    const { loadModules, loadRoles } = await import('../src/logic/load-templates.js');
    // @ts-ignore plain JS loader
    const { loadExternalSkill } = await import('../src/logic/external-skills.js');
    const templatesDir = resolve('templates');
    const [modules, roles] = await Promise.all([loadModules(templatesDir), loadRoles(templatesDir)]);
    const roleNames = new Set(roles.map((r: any) => r.name));
    const entries = modules.flatMap((m: any) => m.externalSkills ?? []);
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) {
      expect(entry.roles.length, entry.skill).toBeGreaterThan(0);
      for (const role of entry.roles) expect(roleNames.has(role), `${entry.skill}:${role}`).toBe(true);
      await expect(loadExternalSkill(templatesDir, entry.source, entry.skill)).resolves.toBeTruthy();
    }
  });

  it('assembles exactly the declared superpowers role-to-skill matrix', async () => {
    const templatesDir = resolve('templates');
    const outputDir = await mkdtemp(join(tmpdir(), 'superpowers-matrix-'));
    try {
      const meta = JSON.parse(
        await (await import('node:fs/promises')).readFile(
          join(templatesDir, 'modules/superpowers-engineering/module.meta.json'),
          'utf-8',
        ),
      );
      const result = await assembleCompany({
        companyName: 'Matrix',
        templatesDir,
        outputDir,
        moduleNames: ['superpowers-engineering'],
        extraRoleNames: ['engineer', 'qa', 'devops', 'code-reviewer', 'security-engineer'],
      });
      const expected = new Map<string, string[]>();
      for (const e of meta.externalSkills)
        for (const role of e.roles) expected.set(role, [...(expected.get(role) ?? []), e.skill]);
      for (const [role, skills] of expected)
        expect([...(result.roleSkillSlugs.get(role) ?? [])].sort(), role).toEqual([...skills].sort());
      expect(result.roleSkillSlugs.get('ceo') ?? []).toEqual([]);
      const doc = await (await import('node:fs/promises')).readFile(
        join(result.companyDir, 'docs/superpowers-integration.md'),
        'utf-8',
      );
      for (const e of meta.externalSkills) expect(doc).toContain(`\`${e.skill}\``);
    } finally {
      await rm(outputDir, { recursive: true, force: true });
    }
  });
});
