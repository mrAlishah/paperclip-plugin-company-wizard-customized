import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-ignore plain JS assembler
import { assembleCompany, syncAgentSharedDocs } from '../src/logic/assemble.js';
// @ts-ignore plain JS loader
import { resolveProvisioningPolicy } from '../src/logic/provisioning-policy.js';
import { normalizeStudioGates, resolveEffectiveGates } from '../src/logic/studio-gates.js';

const templatesDir = resolve('templates');
const temps: string[] = [];
afterEach(async () => {
  for (const dir of temps.splice(0)) await rm(dir, { recursive: true, force: true });
});
const temp = async (prefix: string) => {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
};

async function assemblePreset(name: string) {
  const preset = JSON.parse(await readFile(join(templatesDir, 'presets', name, 'preset.meta.json'), 'utf-8'));
  const result = await assembleCompany({
    companyName: `Paths ${name}`,
    templatesDir,
    outputDir: await temp('bundle-paths-'),
    moduleNames: preset.modules,
    extraRoleNames: preset.roles ?? [],
    provisioningPolicy: resolveProvisioningPolicy(preset),
    ...(preset.studio
      ? { studioGates: resolveEffectiveGates(normalizeStudioGates(preset.studio.gates), null) }
      : {}),
  });
  return result.companyDir as string;
}

/**
 * Mirrors the Paperclip runner: the instructions bundle is a recursive copy of
 * the agent's instructions root (symlinks skipped) in a separate read-only
 * directory, and the agent's working directory is elsewhere. Every relative
 * link in AGENTS.md must resolve inside that copy.
 */
async function runnerBundle(companyDir: string, role: string) {
  const bundle = join(await temp('runtime-context-assets-'), 'bundles', role);
  await cp(join(companyDir, 'agents', role), bundle, { recursive: true, verbatimSymlinks: true });
  return bundle;
}

// Company reference docs are lowercase-kebab; UPPERCASE `docs/X.md` are project outputs in the project workspace.
const docLinks = (text: string) =>
  [...text.matchAll(/`((?:\.\.\/)*docs\/[a-z0-9][a-z0-9.-]*\.md)`/g)].map((m) => m[1]);

describe('instruction bundle paths', () => {
  it.each(['studio', ...['fast', 'full', 'startup'].filter((p) => existsSync(join(templatesDir, 'presets', p)))])(
    'resolves every shared-doc link of the %s preset inside each agent bundle',
    async (preset) => {
      const companyDir = await assemblePreset(preset);
      const roles = (await readdir(join(companyDir, 'agents'), { withFileTypes: true })).filter((d) => d.isDirectory());
      expect(roles.length).toBeGreaterThan(0);
      for (const { name: role } of roles) {
        const bundle = await runnerBundle(companyDir, role);
        const agentsMd = await readFile(join(bundle, 'AGENTS.md'), 'utf-8');
        const links = docLinks(agentsMd);
        expect(links.filter((l) => l.startsWith('../')), role).toEqual([]);
        for (const link of links) {
          expect(existsSync(join(bundle, link)), `${role}: ${link}`).toBe(true);
          expect(await readFile(join(bundle, link), 'utf-8')).toBe(
            await readFile(join(companyDir, link), 'utf-8'),
          );
        }
        for (const sibling of agentsMd.match(/`(HEARTBEAT|SOUL|TOOLS)\.md`/g) ?? []) {
          expect(existsSync(join(bundle, sibling.slice(1, -1))), `${role}: ${sibling}`).toBe(true);
        }
      }
      // The coordinator links every company doc.
      const ceo = await readFile(join(companyDir, 'agents', 'ceo', 'AGENTS.md'), 'utf-8');
      const companyDocs = (await readdir(join(companyDir, 'docs'))).filter((f) => f.endsWith('.md'));
      expect(new Set(docLinks(ceo))).toEqual(new Set(companyDocs.map((f) => `docs/${f}`)));
    },
  );

  it('refreshes the copies after a company doc is edited', async () => {
    const companyDir = await assemblePreset('studio');
    await writeFile(join(companyDir, 'docs', 'authority-matrix.md'), '# Edited matrix\n');
    await syncAgentSharedDocs(companyDir);
    expect(await readFile(join(companyDir, 'agents', 'ceo', 'docs', 'authority-matrix.md'), 'utf-8')).toBe(
      '# Edited matrix\n',
    );
  });

  it('migrates instructions written with the old ../../docs links', async () => {
    const companyDir = await temp('legacy-company-');
    await cp(join(templatesDir, 'modules', 'backlog', 'docs'), join(companyDir, 'docs'), { recursive: true });
    const doc = (await readdir(join(companyDir, 'docs')))[0];
    const roleDir = join(companyDir, 'agents', 'ceo');
    await mkdir(roleDir, { recursive: true });
    await writeFile(
      join(roleDir, 'AGENTS.md'),
      `# CEO\n\n## Shared Documentation\n\nReference docs relevant to your role (paths are relative to this AGENTS.md, in the shared company docs dir):\n\nRead: \`../../docs/${doc}\`\n`,
    );
    await syncAgentSharedDocs(companyDir);
    const migrated = await readFile(join(roleDir, 'AGENTS.md'), 'utf-8');
    expect(migrated).toContain(`Read: \`docs/${doc}\``);
    expect(migrated).not.toContain('../../docs');
    expect(migrated).toContain('read-only instruction root');
    expect(existsSync(join(await runnerBundle(companyDir, 'ceo'), 'docs', doc))).toBe(true);
  });
});
