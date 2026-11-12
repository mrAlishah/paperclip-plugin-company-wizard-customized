import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadExternalSkill } from './external-skills.js';

const TEMPLATES = fileURLToPath(new URL('../../templates', import.meta.url));
const SELECTED = [
  'test-driven-development',
  'systematic-debugging',
  'verification-before-completion',
  'receiving-code-review',
];

describe('loadExternalSkill (bundled superpowers)', () => {
  for (const skill of SELECTED) {
    it(`loads pinned ${skill} with provenance and its license`, async () => {
      const loaded = await loadExternalSkill(TEMPLATES, 'superpowers', skill);
      const upstream = await readFile(
        join(TEMPLATES, 'external-skills/superpowers/skills', skill, 'SKILL.md'),
        'utf-8',
      );
      assert.ok(loaded.markdown.startsWith(upstream), 'upstream SKILL.md text is unmodified');
      assert.match(loaded.markdown, /## Paperclip integration/);
      assert.match(loaded.markdown, /obra\/superpowers/);
      assert.match(loaded.markdown, /7\.0\.1/);
      assert.ok(loaded.markdown.includes(loaded.bundleHash));
      assert.ok(loaded.files.some((f) => f.path === 'LICENSE' && /MIT License/.test(f.content)));
      assert.ok(loaded.description.length > 10);
      assert.ok(!loaded.files.some((f) => f.path === 'SKILL.md'));
    });
  }

  it('ships every support file a selected SKILL.md references', async () => {
    const tdd = await loadExternalSkill(TEMPLATES, 'superpowers', 'test-driven-development');
    assert.deepEqual(tdd.files.map((f) => f.path).sort(), ['LICENSE', 'writing-good-tests.md']);
    const dbg = await loadExternalSkill(TEMPLATES, 'superpowers', 'systematic-debugging');
    assert.deepEqual(dbg.files.map((f) => f.path).sort(), [
      'LICENSE',
      'condition-based-waiting-example.ts',
      'condition-based-waiting.md',
      'defense-in-depth.md',
      'find-polluter.sh',
      'root-cause-tracing.md',
    ]);
    assert.equal(dbg.files.find((f) => f.path === 'find-polluter.sh').executable, true);
  });
});

describe('loadExternalSkill integrity and path safety', () => {
  async function copySource() {
    const dir = await mkdtemp(join(tmpdir(), 'ext-skill-'));
    await cp(join(TEMPLATES, 'external-skills'), join(dir, 'external-skills'), {
      recursive: true,
    });
    return dir;
  }

  it('refuses a file whose content no longer matches its pin', async () => {
    const dir = await copySource();
    try {
      await writeFile(
        join(dir, 'external-skills/superpowers/skills/receiving-code-review/SKILL.md'),
        'tampered',
      );
      await assert.rejects(
        loadExternalSkill(dir, 'superpowers', 'receiving-code-review'),
        /integrity/i,
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('changes the bundle hash when a support file changes and is re-pinned', async () => {
    const dir = await copySource();
    try {
      const before = await loadExternalSkill(dir, 'superpowers', 'test-driven-development');
      const rel = 'skills/test-driven-development/writing-good-tests.md';
      const sourcePath = join(dir, 'external-skills/superpowers/source.json');
      await writeFile(join(dir, 'external-skills/superpowers', rel), 'changed\n');
      const source = JSON.parse(await readFile(sourcePath, 'utf-8'));
      source.files[rel] = createHash('sha256').update('changed\n').digest('hex');
      await writeFile(sourcePath, JSON.stringify(source));
      const after = await loadExternalSkill(dir, 'superpowers', 'test-driven-development');
      assert.notEqual(before.bundleHash, after.bundleHash);
      assert.notEqual(before.markdown, after.markdown);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('rejects unsafe source or skill names and unknown skills', async () => {
    await assert.rejects(loadExternalSkill(TEMPLATES, '../roles', 'ceo'), /invalid/i);
    await assert.rejects(loadExternalSkill(TEMPLATES, 'superpowers', '../../x'), /invalid/i);
    await assert.rejects(
      loadExternalSkill(TEMPLATES, 'superpowers', 'brainstorming'),
      /not pinned/i,
    );
    await assert.rejects(loadExternalSkill(TEMPLATES, 'missing-source', 'x'), /source/i);
  });
});

describe('loadExternalSkill pinned permissions and license', () => {
  async function withSource(mutate) {
    const dir = await mkdtemp(join(tmpdir(), 'ext-skill-pin-'));
    await cp(join(TEMPLATES, 'external-skills'), join(dir, 'external-skills'), { recursive: true });
    const sourcePath = join(dir, 'external-skills/superpowers/source.json');
    const source = JSON.parse(await readFile(sourcePath, 'utf-8'));
    mutate(source);
    await writeFile(sourcePath, JSON.stringify(source));
    return dir;
  }

  it('marks only pinned paths executable', async () => {
    const dir = await withSource((s) => {
      s.executable = [];
    });
    try {
      const dbg = await loadExternalSkill(dir, 'superpowers', 'systematic-debugging');
      assert.equal(dbg.files.find((f) => f.path === 'find-polluter.sh').executable, false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('rejects an executable that is not pinned and a source without a pinned license', async () => {
    const unpinned = await withSource((s) => {
      s.executable = ['skills/systematic-debugging/evil.sh'];
    });
    const unlicensed = await withSource((s) => {
      delete s.files.LICENSE;
    });
    try {
      await assert.rejects(
        loadExternalSkill(unpinned, 'superpowers', 'systematic-debugging'),
        /not pinned/,
      );
      await assert.rejects(
        loadExternalSkill(unlicensed, 'superpowers', 'receiving-code-review'),
        /LICENSE/,
      );
    } finally {
      await rm(unpinned, { recursive: true, force: true });
      await rm(unlicensed, { recursive: true, force: true });
    }
  });
});
