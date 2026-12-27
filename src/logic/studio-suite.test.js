import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, access } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { assembleCompany } from './assemble.js';
import { loadModules, loadPresets } from './load-templates.js';
import { buildModuleDeps, expandModuleDeps } from './resolve.js';

const TEMPLATES = resolve(import.meta.dirname, '..', '..', 'templates');
/** Launch-argument compatibility: each assigned skill adds ~172 B to a 4096 B runner argument. */
const MAX_SKILLS_PER_AGENT = 12;

async function assembleStudio(outputDir, { withoutStudioWorkflow = false } = {}) {
  const studio = (await loadPresets(TEMPLATES)).find((p) => p.name === 'studio');
  assert.ok(studio, 'studio preset exists');
  const { requires } = buildModuleDeps(await loadModules(TEMPLATES));
  let { expanded } = expandModuleDeps(studio.modules, requires);
  if (withoutStudioWorkflow) expanded = expanded.filter((m) => m !== 'studio-workflow');
  const result = await assembleCompany({
    companyName: 'SuiteCheck',
    existingCompanyId: 'existing',
    moduleNames: expanded,
    extraRoleNames: studio.roles,
    outputDir,
    templatesDir: TEMPLATES,
  });
  return { studio, result };
}

describe('Studio preset: Navigator and skill-size compatibility (offline)', () => {
  let outputDir;
  beforeEach(async () => {
    outputDir = await mkdtemp(join(tmpdir(), 'suite-'));
  });
  afterEach(async () => {
    await rm(outputDir, { recursive: true, force: true });
  });

  it('includes the Studio Navigator with instructions and no skills', async () => {
    const { studio, result } = await assembleStudio(outputDir);
    assert.ok(studio.roles.includes('studio-navigator'));
    const agents = await readFile(
      join(result.companyDir, 'agents', 'studio-navigator', 'AGENTS.md'),
      'utf8',
    );
    assert.match(agents, /GET only/);
    assert.match(agents, /not host-enforced/i);
    assert.deepEqual(result.roleSkillSlugs.get('studio-navigator') ?? [], []);
  });

  it('points the Navigator at the authoritative workflow and authority docs, which exist', async () => {
    const { result } = await assembleStudio(outputDir);
    const agents = await readFile(
      join(result.companyDir, 'agents', 'studio-navigator', 'AGENTS.md'),
      'utf8',
    );
    for (const doc of ['studio-workflow.md', 'studio-authority-matrix.md']) {
      assert.ok(agents.includes(`docs/${doc}`), `instructions name docs/${doc}`);
      assert.ok(agents.includes(`Read: \`docs/${doc}\``), `shared-docs link for ${doc}`);
      // The Runner copies agents/<role>/ elsewhere, so the doc must sit inside it.
      await access(join(result.companyDir, 'agents', 'studio-navigator', 'docs', doc));
    }
    assert.match(agents, /Never guess/);
    assert.match(agents, /Workflow A, B or C/);
  });

  it('does not link workflow docs to the Navigator when the module is absent', async () => {
    const { result } = await assembleStudio(outputDir, { withoutStudioWorkflow: true });
    const agents = await readFile(
      join(result.companyDir, 'agents', 'studio-navigator', 'AGENTS.md'),
      'utf8',
    );
    assert.ok(!agents.includes('Read: `docs/studio-workflow.md`'));
  });

  it('tells agents one consistent story about blockers and the delivery tasks', async () => {
    const { result } = await assembleStudio(outputDir);
    const skill = result.companySkills.find((s) => s.slug === 'studio-request-triage').markdown;
    const doc = await readFile(join(result.companyDir, 'docs', 'studio-workflow.md'), 'utf8');
    for (const text of [skill, doc]) {
      assert.doesNotMatch(text, /any `blockedByIssueIds`/);
      assert.doesNotMatch(text, /Create the tasks up front/);
      assert.match(text, /Never change a blocker you did not create/);
      assert.match(text, /Implementation → Code review and QA → Delivery/);
    }
    const matrix = await readFile(
      join(result.companyDir, 'docs', 'studio-authority-matrix.md'),
      'utf8',
    );
    // Every text that reserves blockers for the operator must allow the rework round,
    // or a careful CEO never links the new review tasks and Delivery is never woken.
    for (const text of [skill, matrix])
      for (const line of text.split('\n').filter((l) => /changing gate|change to gates/i.test(l)))
        assert.match(line, /rework round/);
    assert.doesNotMatch(skill, /Never do these things/);
    assert.doesNotMatch(doc, /Every code change goes through the pull request workflow/);
  });

  it('says that a changed company document must be changed in the agent copies too', async () => {
    const { result } = await assembleStudio(outputDir);
    const agents = await readFile(join(result.companyDir, 'agents', 'ceo', 'AGENTS.md'), 'utf8');
    assert.match(agents, /does not update these copies/);
  });

  it('tells every agent to report status with the finish tools when it has them', async () => {
    const { studio, result } = await assembleStudio(outputDir);
    for (const role of ['ceo', ...studio.roles]) {
      const agents = await readFile(join(result.companyDir, 'agents', role, 'AGENTS.md'), 'utf8');
      assert.equal(agents.split('## Reporting task status').length, 2, `${role}: exactly once`);
      assert.match(agents, /If you have `paperclip_finish` and `paperclip_block`/, role);
      assert.match(agents, /Without those tools/, `${role} keeps the PATCH path`);
    }
  });

  it('does not demand a push from a repository without a remote', async () => {
    const { result } = await assembleStudio(outputDir);
    const texts = [
      result.companySkills.find((s) => s.slug === 'git-workflow').markdown,
      await readFile(join(result.companyDir, 'docs', 'git-workflow.md'), 'utf8'),
    ];
    for (const text of texts) {
      const rule = text
        .split('\n')
        .find((l) => l.startsWith('- Never mark an issue as `done` unless'));
      assert.match(rule, /if the repository has a remote/);
    }
  });

  it('keeps every agent under the skill budget and the CEO free of fallback skills', async () => {
    const { result } = await assembleStudio(outputDir);
    for (const [role, slugs] of result.roleSkillSlugs) {
      assert.ok(
        slugs.length <= MAX_SKILLS_PER_AGENT,
        `${role} has ${slugs.length} skills (max ${MAX_SKILLS_PER_AGENT})`,
      );
    }
    const ceo = result.roleSkillSlugs.get('ceo') ?? [];
    assert.ok(ceo.includes('studio-request-triage'), 'CEO keeps the triage skill');
    assert.deepEqual(
      ceo.filter((s) => s.includes('fallback')),
      [],
      'no fallback skills while primary owners are present',
    );
  });

  it('the primary-only policy removes only fallback skills and keeps the accepted engineering coverage', async () => {
    const withPolicy = (await assembleStudio(outputDir)).result.roleSkillSlugs;
    const outputDir2 = await mkdtemp(join(tmpdir(), 'suite-b-'));
    try {
      const without = (await assembleStudio(outputDir2, { withoutStudioWorkflow: true })).result
        .roleSkillSlugs;
      const all = new Set([...withPolicy.keys(), ...without.keys()]);
      for (const role of all) {
        const kept = new Set(withPolicy.get(role) ?? []);
        const before = new Set(without.get(role) ?? []);
        for (const slug of before)
          if (!kept.has(slug))
            assert.ok(slug.includes('fallback'), `${role} lost non-fallback skill ${slug}`);
        for (const slug of kept)
          if (!before.has(slug))
            assert.equal(slug, 'studio-request-triage', `${role} gained unexpected ${slug}`);
      }
    } finally {
      await rm(outputDir2, { recursive: true, force: true });
    }

    // Superpowers (pinned v7.0.2) and core engineering skills stay with their roles.
    const has = (role, slugs) => {
      const got = new Set(withPolicy.get(role) ?? []);
      for (const slug of slugs) assert.ok(got.has(slug), `${role} must keep ${slug}`);
    };
    has('engineer', [
      'test-driven-development',
      'systematic-debugging',
      'verification-before-completion',
      'receiving-code-review',
      'pr-workflow',
    ]);
    has('qa', ['systematic-debugging', 'verification-before-completion']);
    has('code-reviewer', ['verification-before-completion']);
    has('devops', ['verification-before-completion']);
    has('security-engineer', ['verification-before-completion']);
    has('ceo', ['studio-request-triage']);
  });

  it('still installs fallbacks outside the Studio (policy is opt-in per module)', async () => {
    const { result } = await assembleStudio(outputDir, { withoutStudioWorkflow: true });
    const ceo = result.roleSkillSlugs.get('ceo') ?? [];
    assert.ok(
      ceo.some((s) => s.includes('fallback')),
      'default graceful-degradation behaviour is unchanged without the flag',
    );
  });

  it('does not create the Navigator agent files in a company without the role', async () => {
    const result = await assembleCompany({
      companyName: 'NoNav',
      existingCompanyId: 'existing',
      moduleNames: ['backlog'],
      extraRoleNames: ['product-owner'],
      outputDir,
      templatesDir: TEMPLATES,
    });
    await assert.rejects(access(join(result.companyDir, 'agents', 'studio-navigator')));
  });
});
