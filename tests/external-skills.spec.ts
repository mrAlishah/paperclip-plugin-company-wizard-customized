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

const MARKER = '## Runtime scope and document locations';
const WIZARD_MD = `${SKILL.markdown}\n${MARKER}\n`;

/** In-memory host: skill files keyed by path, optionally dropping writes. */
function fakeHost(initial: Record<string, { content: string; executable?: boolean }> | null, opts: { dropWrites?: boolean } = {}) {
  const files = new Map(Object.entries(initial ?? {}));
  const listed = initial
    ? [
        {
          id: 'sk-1',
          key: 'company/co/systematic-debugging',
          slug: 'systematic-debugging',
          name: 'systematic-debugging',
          description: 'debug',
          sourceType: 'managed',
          editable: true,
        },
      ]
    : [];
  const notFound = () => Object.assign(new Error('not found'), { status: 404 });
  return {
    files,
    listCompanySkills: vi.fn().mockResolvedValue(listed),
    createCompanySkill: vi.fn().mockImplementation(async (_co: string, input: any) => {
      files.set('SKILL.md', { content: input.markdown });
      return { id: 'sk-1', key: 'company/co/systematic-debugging' };
    }),
    getCompanySkill: vi.fn().mockImplementation(async () => ({
      markdown: files.get('SKILL.md')?.content ?? '',
      fileInventory: [...files.keys()].map((path) => ({ path })),
    })),
    getCompanySkillFile: vi.fn().mockImplementation(async (_co: string, _id: string, path: string) => {
      const file = files.get(path);
      if (!file) throw notFound();
      return { path, content: file.content, executable: Boolean(file.executable), encoding: 'utf8' };
    }),
    updateCompanySkillFile: vi.fn().mockImplementation(async (_co: string, _id: string, body: any) => {
      if (!opts.dropWrites) files.set(body.path, { content: body.content, executable: body.executable });
      return {};
    }),
    updateCompanySkill: vi.fn().mockResolvedValue({}),
    renameCompanySkill: vi.fn().mockResolvedValue({}),
  };
}
const writtenPaths = (host: ReturnType<typeof fakeHost>) =>
  host.updateCompanySkillFile.mock.calls.map(([, , body]: any[]) => body.path);

describe('multi-file Company Skill provisioning', () => {
  it('creates a skill, writes every support file with its pinned executable bit, and verifies it', async () => {
    const host = fakeHost(null);
    const skill = { ...SKILL, markdown: WIZARD_MD };
    const keys = await provisionCompanySkills(host, 'co', [skill], vi.fn());
    expect(keys.get('systematic-debugging')).toBe('company/co/systematic-debugging');
    expect(writtenPaths(host)).toEqual(['helper.md', 'tool.sh']);
    expect(host.files.get('tool.sh')).toEqual({ content: 'echo hi\n', executable: true });
    expect(host.files.get('helper.md')?.executable).toBe(false);
  });

  it('repairs missing, stale and wrongly-permissioned bundle files only, leaving operator files alone', async () => {
    const host = fakeHost({
      'SKILL.md': { content: `old\n${MARKER}\n` },
      'helper.md': { content: '# stale\n' },
      'notes.md': { content: 'operator notes' },
    });
    const warn = vi.fn();
    const keys = await provisionCompanySkills(host, 'co', [{ ...SKILL, markdown: WIZARD_MD }], vi.fn(), {
      continueOnError: true,
      onWarning: warn,
    });
    expect(writtenPaths(host)).toEqual(['helper.md', 'tool.sh', 'SKILL.md']);
    expect(host.files.get('notes.md')?.content).toBe('operator notes');
    expect(keys.has('systematic-debugging')).toBe(true);
    expect(warn).not.toHaveBeenCalled();

    // Second run is idempotent: nothing differs, nothing is written.
    host.updateCompanySkillFile.mockClear();
    await provisionCompanySkills(host, 'co', [{ ...SKILL, markdown: WIZARD_MD }], vi.fn());
    expect(host.updateCompanySkillFile).not.toHaveBeenCalled();

    // An executable bit removed on the host is restored.
    host.files.set('tool.sh', { content: 'echo hi\n', executable: false });
    await provisionCompanySkills(host, 'co', [{ ...SKILL, markdown: WIZARD_MD }], vi.fn());
    expect(writtenPaths(host)).toEqual(['tool.sh']);
    expect(host.files.get('tool.sh')?.executable).toBe(true);
  });

  it('never overwrites a same-slug skill that has no Company Wizard marker', async () => {
    const host = fakeHost({ 'SKILL.md': { content: '# my own debugging notes\n' } });
    const warn = vi.fn();
    const keys = await provisionCompanySkills(host, 'co', [{ ...SKILL, markdown: WIZARD_MD }], vi.fn(), {
      continueOnError: true,
      onWarning: warn,
    });
    expect(host.updateCompanySkillFile).not.toHaveBeenCalled();
    expect(host.files.get('SKILL.md')?.content).toBe('# my own debugging notes\n');
    expect(warn.mock.calls[0][0]).toMatch(/user-managed/);
    expect(keys.has('systematic-debugging')).toBe(true);
  });

  it('does not assign a skill whose support files fail verification, and says so', async () => {
    const host = fakeHost({ 'SKILL.md': { content: `old\n${MARKER}\n` } }, { dropWrites: true });
    const warn = vi.fn();
    const keys = await provisionCompanySkills(host, 'co', [{ ...SKILL, markdown: WIZARD_MD }], vi.fn(), {
      continueOnError: true,
      onWarning: warn,
    });
    expect(keys.has('systematic-debugging')).toBe(false);
    expect(warn.mock.calls.at(-1)?.[0]).toMatch(/incomplete.*not assigned/);
  });

  it('fails a new company visibly when a created skill cannot be completed', async () => {
    const host = fakeHost(null, { dropWrites: true });
    await expect(
      provisionCompanySkills(host, 'co', [{ ...SKILL, markdown: WIZARD_MD }], vi.fn()),
    ).rejects.toThrow(/did not match its pinned content/);
  });

  it('leaves single-file skills on the legacy path without readback', async () => {
    const client = {
      listCompanySkills: vi.fn().mockResolvedValue([]),
      createCompanySkill: vi.fn().mockResolvedValue({ id: 'sk-2', key: 'company/co/ci-cd' }),
      updateCompanySkillFile: vi.fn(),
      getCompanySkill: vi.fn(),
      getCompanySkillFile: vi.fn(),
    };
    await provisionCompanySkills(
      client,
      'co',
      [{ slug: 'ci-cd', name: 'CI/CD', markdown: '# ci\n' }],
      vi.fn(),
    );
    expect(client.updateCompanySkillFile).not.toHaveBeenCalled();
    expect(client.getCompanySkill).not.toHaveBeenCalled();
    expect(client.getCompanySkillFile).not.toHaveBeenCalled();
  });

  it('updates a Wizard-marked single-file host-managed skill and skips an unmarked one', async () => {
    const make = (markdown: string) => ({
      listCompanySkills: vi.fn().mockResolvedValue([
        {
          id: 'sk-3',
          key: 'company/co/ci-cd',
          slug: 'ci-cd',
          name: 'ci-cd',
          sourceType: 'managed',
          editable: true,
        },
      ]),
      getCompanySkill: vi.fn().mockResolvedValue({ markdown }),
      updateCompanySkillFile: vi.fn().mockResolvedValue({}),
      updateCompanySkill: vi.fn().mockResolvedValue({}),
    });
    const desired = [{ slug: 'ci-cd', name: 'CI/CD', markdown: `# ci v2\n${MARKER}\n` }];
    const marked = make(`# ci v1\n${MARKER}\n`);
    await provisionCompanySkills(marked, 'co', desired, vi.fn());
    expect(marked.updateCompanySkillFile).toHaveBeenCalledWith(
      'co',
      'sk-3',
      expect.objectContaining({ path: 'SKILL.md' }),
    );
    const unmarked = make('# operator ci\n');
    await provisionCompanySkills(unmarked, 'co', desired, vi.fn(), { continueOnError: true });
    expect(unmarked.updateCompanySkillFile).not.toHaveBeenCalled();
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

  it('fails assembly visibly on a tampered pinned skill instead of provisioning it', async () => {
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
      await expect(
        assembleCompany({
          companyName: 'Tamper',
          templatesDir,
          outputDir: join(dir, 'out'),
          moduleNames: ['ext'],
          extraRoleNames: ['engineer'],
        }),
      ).rejects.toThrow(/requires external skill superpowers\/systematic-debugging.*integrity/);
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
