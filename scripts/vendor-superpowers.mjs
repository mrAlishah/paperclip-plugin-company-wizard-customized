#!/usr/bin/env node
// On-demand, explicit vendoring of obra/superpowers skills into
// templates/external-skills/superpowers/. No runtime fetching, no automatic updates.
//
//   node scripts/vendor-superpowers.mjs verify
//   node scripts/vendor-superpowers.mjs check
//   node scripts/vendor-superpowers.mjs fetch  <tag|commit> [--accept] [--allow-license-change]
//   node scripts/vendor-superpowers.mjs fetch  --from-dir <extracted-upstream> --version <v> --commit <sha> [--accept]
//
// Without --accept nothing is written: the candidate is validated and a change report is printed.
// Roll back with `git checkout -- templates/external-skills` (or revert the commit), then `verify`.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
  mkdirSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_DIR = join(ROOT, 'templates', 'external-skills', 'superpowers');
const MODULE_META = join(
  ROOT,
  'templates',
  'modules',
  'superpowers-engineering',
  'module.meta.json',
);
const REPO = 'obra/superpowers';
const TEXT_EXT = new Set(['.md', '.ts', '.sh']);
// Upstream skill-eval artifacts are not behavioral instructions and are never vendored.
const EXCLUDED = [/^test-.*\.md$/, /^CREATION-LOG\.md$/];
// The only file allowed to carry the executable bit / be a script. Anything else is rejected.
const ALLOWED_EXECUTABLE = new Set(['skills/systematic-debugging/find-polluter.sh']);
// Phrases that would make an imported skill compete with Paperclip's native orchestration.
const REVIEW_PATTERNS = [
  /git worktree/i,
  /\bsubagent/i,
  /dispatch(ing)? (parallel )?agents?/i,
  /\bTask tool\b/,
  /TodoWrite/,
  /REQUIRED SUB-SKILL/,
  /finishing-a-development-branch/,
  /\bgit push\b/i,
  /\bgh pr (create|merge)\b/i,
  /curl .*\|\s*(ba)?sh/i,
  /\bnpm (install|publish)\b/i,
  /\brm -rf\b/,
];

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const fail = (message) => {
  console.error(`✗ ${message}`);
  process.exit(1);
};
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

export function approvedSkills() {
  const meta = readJson(MODULE_META);
  const entries = (meta.externalSkills ?? []).filter((e) => e.source === 'superpowers');
  // Named in upstream prose only; never installed. Each addition is a reviewed decision in the module file.
  return {
    names: [...new Set(entries.map((e) => e.skill))].sort(),
    informational: meta.informationalReferences ?? [],
  };
}

function walk(dir, base = dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`symlink rejected: ${relative(base, full)}`);
    if (entry.isDirectory()) out.push(...walk(full, base));
    else out.push(relative(base, full).split(sep).join('/'));
  }
  return out.sort();
}

/** Build a validated candidate from an extracted upstream tree. Throws on any violation. */
export function buildCandidate(upstreamDir, { names, informational = [] }) {
  const problems = [];
  const files = {};
  const executable = [];
  const contents = {};
  const allowedRefs = new Set([...names, ...informational]);
  for (const rel of ['LICENSE']) {
    const p = join(upstreamDir, rel);
    if (!existsSync(p)) problems.push('LICENSE is missing');
    else contents[rel] = readFileSync(p);
  }
  if (contents.LICENSE && !/MIT License/i.test(contents.LICENSE.toString('utf8')))
    problems.push('LICENSE is not the MIT license');
  for (const name of names) {
    const skillDir = join(upstreamDir, 'skills', name);
    if (!existsSync(join(skillDir, 'SKILL.md'))) {
      problems.push(`skill "${name}" has no SKILL.md upstream`);
      continue;
    }
    for (const rel of walk(skillDir, upstreamDir)) {
      const base = rel.split('/').pop();
      if (EXCLUDED.some((re) => re.test(base))) continue;
      const full = join(upstreamDir, rel);
      const ext = base.includes('.') ? `.${base.split('.').pop()}` : '';
      if (rel.split('/').some((part) => part === '..' || part === '' || part.startsWith('.')))
        problems.push(`unsafe path: ${rel}`);
      else if (!TEXT_EXT.has(ext)) problems.push(`unsupported file type: ${rel}`);
      else {
        const isScript = ext === '.sh' || (lstatSync(full).mode & 0o111) !== 0;
        if (isScript && !ALLOWED_EXECUTABLE.has(rel))
          problems.push(`unexpected executable/script: ${rel}`);
        if (ALLOWED_EXECUTABLE.has(rel)) executable.push(rel);
        contents[rel] = readFileSync(full);
      }
    }
    const skillMd = contents[`skills/${name}/SKILL.md`]?.toString('utf8') ?? '';
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(skillMd)?.[1] ?? '';
    if (!new RegExp(`^name:\\s*${name}\\s*$`, 'm').test(fm))
      problems.push(`skill "${name}": frontmatter name must equal "${name}"`);
    if (!/^description:\s*\S/m.test(fm))
      problems.push(`skill "${name}": frontmatter description is missing`);
  }
  for (const [rel, buf] of Object.entries(contents)) {
    if (!rel.endsWith('.md')) continue;
    for (const m of buf.toString('utf8').matchAll(/superpowers:([a-z0-9-]+)/g))
      if (!allowedRefs.has(m[1]))
        problems.push(`${rel}: references unapproved skill "superpowers:${m[1]}"`);
  }
  for (const rel of ALLOWED_EXECUTABLE)
    if (contents[rel] === undefined && names.some((n) => rel.startsWith(`skills/${n}/`)))
      problems.push(`approved executable ${rel} is missing`);
  if (problems.length) throw Object.assign(new Error(problems.join('\n  ')), { problems });
  for (const [rel, buf] of Object.entries(contents)) files[rel] = sha256(buf);
  const review = [];
  for (const [rel, buf] of Object.entries(contents))
    buf
      .toString('utf8')
      .split('\n')
      .forEach((line, i) => {
        for (const re of REVIEW_PATTERNS)
          if (re.test(line)) review.push(`${rel}:${i + 1}: ${line.trim().slice(0, 110)}`);
      });
  return {
    files: Object.fromEntries(Object.entries(files).sort()),
    contents,
    executable: executable.sort(),
    review,
  };
}

export function diffAgainstVendored(candidate) {
  const current = existsSync(join(SOURCE_DIR, 'source.json'))
    ? readJson(join(SOURCE_DIR, 'source.json')).files
    : {};
  const added = Object.keys(candidate.files).filter((f) => !(f in current));
  const removed = Object.keys(current).filter((f) => !(f in candidate.files));
  const changed = Object.keys(candidate.files).filter(
    (f) => f in current && current[f] !== candidate.files[f],
  );
  return { added, removed, changed };
}

function verifyVendored() {
  const source = readJson(join(SOURCE_DIR, 'source.json'));
  const bad = [];
  for (const [rel, hash] of Object.entries(source.files)) {
    const p = join(SOURCE_DIR, rel);
    if (!existsSync(p) || sha256(readFileSync(p)) !== hash) bad.push(rel);
  }
  const onDisk = walk(SOURCE_DIR).filter((f) => f !== 'source.json');
  const extra = onDisk.filter((f) => !(f in source.files));
  return { source, bad, extra };
}

async function upstreamJson(path) {
  const res = await fetch(`https://api.github.com/repos/${REPO}/${path}`, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'company-wizard-vendor' },
  });
  if (!res.ok) throw new Error(`GitHub ${path} → ${res.status}`);
  return res.json();
}

async function retrieve(ref) {
  const isCommit = /^[0-9a-f]{40}$/.test(ref);
  if (!isCommit && !/^v\d+\.\d+\.\d+$/.test(ref))
    fail(
      'Specify a release tag like v7.0.2 or a full 40-character commit (branches are not accepted).',
    );
  const commit = (await upstreamJson(`commits/${ref}`)).sha;
  const dir = mkdtempSync(join(tmpdir(), 'vendor-superpowers-'));
  const tarball = join(dir, 'src.tgz');
  const res = await fetch(`https://codeload.github.com/${REPO}/tar.gz/${commit}`);
  if (!res.ok) throw new Error(`download failed: ${res.status}`);
  writeFileSync(tarball, Buffer.from(await res.arrayBuffer()));
  execFileSync('tar', ['-xzf', tarball, '-C', dir]);
  const root = readdirSync(dir, { withFileTypes: true }).find((e) => e.isDirectory());
  return {
    dir: join(dir, root.name),
    commit,
    tag: isCommit ? null : ref,
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}

function writeVendored(candidate, meta, previous) {
  const names = approvedSkills().names;
  for (const name of names)
    rmSync(join(SOURCE_DIR, 'skills', name), { recursive: true, force: true });
  rmSync(join(SOURCE_DIR, 'LICENSE'), { force: true });
  for (const [rel, buf] of Object.entries(candidate.contents)) {
    mkdirSync(dirname(join(SOURCE_DIR, rel)), { recursive: true });
    writeFileSync(join(SOURCE_DIR, rel), buf);
  }
  writeFileSync(
    join(SOURCE_DIR, 'source.json'),
    `${JSON.stringify(
      {
        name: 'superpowers',
        repository: `https://github.com/${REPO}`,
        version: meta.version,
        tag: meta.tag,
        upstreamCommit: meta.commit,
        license: 'MIT',
        copyright: previous?.copyright ?? 'Copyright (c) 2025 Jesse Vincent',
        retrievedFrom: meta.retrievedFrom,
        retrievedAt: new Date().toISOString().slice(0, 10),
        previousVersion: previous?.version ?? null,
        note: 'Selected skills only (see templates/modules/superpowers-engineering/module.meta.json). Upstream skill-eval artifacts are not vendored. Update with scripts/vendor-superpowers.mjs; roll back with git.',
        files: candidate.files,
        executable: candidate.executable,
      },
      null,
      2,
    )}\n`,
  );
}

const [command, ...args] = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

if (import.meta.url === `file://${process.argv[1]}`) {
  if (command === 'verify') {
    const { source, bad, extra } = verifyVendored();
    if (bad.length || extra.length)
      fail(
        `vendored tree does not match source.json\n  changed/missing: ${bad.join(', ') || '-'}\n  unpinned: ${extra.join(', ') || '-'}`,
      );
    console.log(
      `✓ vendored superpowers ${source.version} (${source.upstreamCommit ?? 'no commit recorded'}) matches ${Object.keys(source.files).length} pinned files`,
    );
  } else if (command === 'check') {
    const source = readJson(join(SOURCE_DIR, 'source.json'));
    const releases = await upstreamJson('releases?per_page=10');
    const latest = releases.find((r) => !r.prerelease && !r.draft);
    const tag = `v${source.version}`;
    console.log(
      `bundled: ${source.version}${source.tag ? ` (${source.tag})` : ''}   latest upstream release: ${latest?.tag_name}`,
    );
    console.log(
      latest?.tag_name === tag
        ? '✓ up to date'
        : `→ review with: node scripts/vendor-superpowers.mjs fetch ${latest?.tag_name}`,
    );
  } else if (command === 'fetch') {
    let ctx;
    const fromDir = value('--from-dir');
    if (fromDir) {
      if (!value('--version') || !/^[0-9a-f]{40}$/.test(value('--commit') ?? ''))
        fail('--from-dir needs --version and a full --commit');
      ctx = {
        dir: resolve(fromDir),
        commit: value('--commit'),
        tag: `v${value('--version')}`,
        cleanup() {},
      };
    } else {
      if (!args[0] || args[0].startsWith('--')) fail('usage: fetch <tag|commit> [--accept]');
      ctx = await retrieve(args[0]);
    }
    try {
      const version =
        value('--version') ??
        ctx.tag?.replace(/^v/, '') ??
        readJson(join(ctx.dir, 'package.json')).version;
      let candidate;
      try {
        candidate = buildCandidate(ctx.dir, approvedSkills());
      } catch (e) {
        fail(`candidate rejected:\n  ${e.message}`);
      }
      const previous = readJson(join(SOURCE_DIR, 'source.json'));
      const diff = diffAgainstVendored(candidate);
      const licenseChanged = diff.changed.includes('LICENSE');
      console.log(
        `candidate ${version} @ ${ctx.commit.slice(0, 12)} (bundled: ${previous.version})`,
      );
      console.log(
        `  added: ${diff.added.join(', ') || '-'}\n  removed: ${diff.removed.join(', ') || '-'}\n  changed: ${diff.changed.join(', ') || '-'}`,
      );
      console.log(
        candidate.review.length
          ? `  REVIEW these behavioral lines before accepting:\n    ${candidate.review.join('\n    ')}`
          : '  no orchestration/execution phrases flagged',
      );
      if (!diff.added.length && !diff.removed.length && !diff.changed.length)
        console.log(
          '  skill content is identical to the bundled version; only provenance would change',
        );
      if (licenseChanged && !flag('--allow-license-change'))
        fail('LICENSE changed; review it and re-run with --allow-license-change');
      if (!flag('--accept')) {
        console.log('Dry run: nothing written. Re-run with --accept after review.');
      } else {
        writeVendored(
          candidate,
          {
            version,
            tag: ctx.tag,
            commit: ctx.commit,
            retrievedFrom: `https://github.com/${REPO}/tree/${ctx.commit}`,
          },
          previous,
        );
        const { bad, extra } = verifyVendored();
        if (bad.length || extra.length) fail('post-write verification failed');
        console.log(
          `✓ vendored ${version}. Run the targeted tests; roll back with: git checkout -- templates/external-skills`,
        );
      }
    } finally {
      ctx.cleanup();
    }
  } else {
    fail(
      'usage: verify | check | fetch <tag|commit> [--accept] [--allow-license-change] | fetch --from-dir <dir> --version <v> --commit <sha> [--accept]',
    );
  }
}
