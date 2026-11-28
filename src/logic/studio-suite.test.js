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
