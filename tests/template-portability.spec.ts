import { describe, it, expect } from 'vitest';
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const TEMPLATES = resolve(__dirname, '..', 'templates');
const MACHINE_PATHS = [/\/Users\/[A-Za-z0-9_.-]+/, /\/home\/[a-z0-9_-]+\//, /C:\\Users\\/];
const SECRET_SHAPES = [
  /sk-ant-[A-Za-z0-9_-]{10,}/,
  /sk-[A-Za-z0-9]{20,}/,
  /ghp_[A-Za-z0-9]{20,}/,
  /AKIA[0-9A-Z]{16}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY/,
  /Bearer [A-Za-z0-9._-]{20,}/,
];

describe('template portability (Master Template candidate)', () => {
  it('ships no machine-specific absolute paths or credential-shaped strings', async () => {
    const files = (await readdir(TEMPLATES, { recursive: true, withFileTypes: true }))
      .filter((e) => e.isFile())
      .map((e) => join(e.parentPath ?? (e as any).path, e.name));
    expect(files.length).toBeGreaterThan(100);
    const findings: string[] = [];
    for (const file of files) {
      const text = await readFile(file, 'utf8').catch(() => '');
      for (const re of [...MACHINE_PATHS, ...SECRET_SHAPES])
        if (re.test(text)) findings.push(`${file.slice(TEMPLATES.length)}: ${re}`);
    }
    expect(findings).toEqual([]);
  });

  it('does not pin a provider, model or effort on the Studio Navigator', async () => {
    const meta = JSON.parse(
      await readFile(join(TEMPLATES, 'roles', 'studio-navigator', 'role.meta.json'), 'utf8'),
    );
    expect(JSON.stringify(meta)).not.toMatch(/gpt-|claude-|opus|sonnet|codex_local|claude_local/i);
  });
});
