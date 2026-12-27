import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildCandidate } from '../../scripts/vendor-superpowers.mjs';

const OPTIONS = { names: ['alpha'], informational: ['beta'] };
const SKILL = (extra = '') =>
  `---\nname: alpha\ndescription: Use when testing\n---\n\n# Alpha\n${extra}\n`;

async function upstream(files = {}, { license = 'MIT License\n' } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'vendor-up-'));
  await writeFile(join(dir, 'LICENSE'), license);
  await mkdir(join(dir, 'skills/alpha'), { recursive: true });
  await writeFile(join(dir, 'skills/alpha/SKILL.md'), SKILL());
  for (const [rel, content] of Object.entries(files)) {
    await mkdir(join(dir, rel, '..'), { recursive: true });
    await writeFile(join(dir, rel), content);
  }
  return dir;
}
const rejects = async (dir, pattern, options = OPTIONS) => {
  try {
    assert.throws(() => buildCandidate(dir, options), pattern);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

describe('buildCandidate', () => {
  it('accepts a clean upstream tree and pins every file', async () => {
    const dir = await upstream({ 'skills/alpha/notes.md': 'see superpowers:beta\n' });
    try {
      const c = buildCandidate(dir, OPTIONS);
      assert.deepEqual(Object.keys(c.files), [
        'LICENSE',
        'skills/alpha/SKILL.md',
        'skills/alpha/notes.md',
      ]);
      assert.match(c.files.LICENSE, /^[0-9a-f]{64}$/);
      assert.deepEqual(c.executable, []);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('skips upstream eval artifacts', async () => {
    const dir = await upstream({
      'skills/alpha/test-pressure-1.md': 'x\n',
      'skills/alpha/CREATION-LOG.md': 'x\n',
    });
    try {
      assert.deepEqual(Object.keys(buildCandidate(dir, OPTIONS).files), [
        'LICENSE',
        'skills/alpha/SKILL.md',
      ]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('rejects an unexpected script', async () => {
    await rejects(
      await upstream({ 'skills/alpha/run.sh': '#!/bin/sh\n' }),
      /unexpected executable\/script: skills\/alpha\/run\.sh/,
    );
  });

  it('rejects an executable bit on a text file', async () => {
    const dir = await upstream({ 'skills/alpha/tool.md': 'x\n' });
    await chmod(join(dir, 'skills/alpha/tool.md'), 0o755);
    await rejects(dir, /unexpected executable/);
  });

  it('rejects unsupported file types', async () => {
    await rejects(await upstream({ 'skills/alpha/payload.js': 'x\n' }), /unsupported file type/);
  });

  it('rejects hidden paths and symlinks', async () => {
    await rejects(await upstream({ 'skills/alpha/.hidden.md': 'x\n' }), /unsafe path/);
    const dir = await upstream();
    await symlink('/etc/passwd', join(dir, 'skills/alpha/link.md'));
    await rejects(dir, /symlink rejected/);
  });

  it('rejects references to unapproved skills but allows approved and informational ones', async () => {
    await rejects(
      await upstream({ 'skills/alpha/a.md': 'run superpowers:subagent-driven-development\n' }),
      /unapproved skill "superpowers:subagent-driven-development"/,
    );
    const dir = await upstream({ 'skills/alpha/a.md': 'superpowers:alpha and superpowers:beta\n' });
    try {
      assert.ok(buildCandidate(dir, OPTIONS));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('rejects structural changes: missing skill, bad frontmatter, non-MIT license', async () => {
    await rejects(await upstream(), /has no SKILL\.md upstream/, {
      names: ['alpha', 'gone'],
      informational: [],
    });
    await rejects(
      await upstream({ 'skills/alpha/SKILL.md': '---\nname: other\ndescription: x\n---\n' }),
      /frontmatter name must equal "alpha"/,
    );
    await rejects(
      await upstream({ 'skills/alpha/SKILL.md': '---\nname: alpha\n---\n' }),
      /description is missing/,
    );
    await rejects(await upstream({}, { license: 'Proprietary\n' }), /not the MIT license/);
  });

  it('flags orchestration and execution phrases for review without rejecting', async () => {
    const dir = await upstream({
      'skills/alpha/a.md': 'Create a git worktree and dispatch parallel agents\n',
    });
    try {
      const c = buildCandidate(dir, OPTIONS);
      assert.ok(c.review.some((l) => /worktree/i.test(l)));
      assert.ok(c.review.some((l) => /dispatch/i.test(l)));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
