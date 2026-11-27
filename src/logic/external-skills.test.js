import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { EXTERNAL_SKILL_MARKER, loadExternalSkill } from './external-skills.js';

const TEMPLATES = resolve('templates');

async function copyTemplates() {
  const dir = await mkdtemp(join(tmpdir(), 'external-skills-'));
  await cp(join(TEMPLATES, 'external-skills'), join(dir, 'external-skills'), { recursive: true });
  return dir;
}

describe('loadExternalSkill', () => {
  it('returns unmodified upstream text, the integration section, support files and the license', async () => {
    const loaded = await loadExternalSkill(TEMPLATES, 'superpowers', 'systematic-debugging');
    const upstream = await readFile(
      join(TEMPLATES, 'external-skills/superpowers/skills/systematic-debugging/SKILL.md'),
      'utf-8',
    );
    assert.ok(loaded.markdown.startsWith(upstream.trimEnd()));
    assert.ok(loaded.markdown.includes(EXTERNAL_SKILL_MARKER));
    assert.match(loaded.markdown, /Paperclip is the only orchestrator/);
    const paths = loaded.files.map((f) => f.path).sort();
    assert.deepEqual(paths, [
      'LICENSE',
      'condition-based-waiting-example.ts',
      'condition-based-waiting.md',
      'defense-in-depth.md',
      'find-polluter.sh',
      'root-cause-tracing.md',
    ]);
    assert.equal(loaded.files.find((f) => f.path === 'find-polluter.sh').executable, true);
    assert.equal(loaded.files.filter((f) => f.executable).length, 1);
    assert.match(loaded.bundleHash, /^[0-9a-f]{64}$/);
  });

  it('refuses a tampered file', async () => {
    const dir = await copyTemplates();
    try {
      await writeFile(
        join(dir, 'external-skills/superpowers/skills/verification-before-completion/SKILL.md'),
        'changed\n',
      );
      await assert.rejects(
        loadExternalSkill(dir, 'superpowers', 'verification-before-completion'),
        /integrity check/,
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('refuses unsafe names and unpinned skills', async () => {
    await assert.rejects(
      loadExternalSkill(TEMPLATES, 'superpowers', '../x'),
      /Invalid external skill/,
    );
    await assert.rejects(loadExternalSkill(TEMPLATES, '..', 'x'), /Invalid external skill/);
    await assert.rejects(
      loadExternalSkill(TEMPLATES, 'superpowers', 'brainstorming'),
      /not pinned/,
    );
  });
});
