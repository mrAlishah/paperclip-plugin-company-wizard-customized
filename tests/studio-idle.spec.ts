import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createTestHarness } from '@paperclipai/plugin-sdk/testing';
import manifest from '../src/manifest.js';
import plugin from '../src/worker.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

type Call = { method: string; url: string; body: any };

/** Stateful mock host: enough of the Paperclip API for a full new-company provision. */
async function provisionStudio(
  hireStatus: 'pending_approval' | 'idle',
  extra: Record<string, unknown> = {},
) {
  const tmp = await mkdtemp(join(tmpdir(), 'studio-idle-'));
  const calls: Call[] = [];
  const skillFiles = new Map<string, { content: string; executable?: boolean }>();
  let seq = 0;
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const path = url.pathname;
    const method = init?.method || 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, url: path + url.search, body });
    const json = (value: unknown, status = 200) =>
      new Response(JSON.stringify(value), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    const id = () => `id-${++seq}`;
    if (path === '/api/companies' && method === 'GET') return json([]);
    if (path === '/api/instance/settings/experimental')
      return json({ enableIsolatedWorkspaces: false });
    if (path === '/api/companies' && method === 'POST')
      return json({ id: 'co-1', name: 'Studio', issuePrefix: 'STU' }, 201);
    if (path === '/api/companies/co-1/skills' && method === 'GET') return json([]);
    if (path === '/api/companies/co-1/skills' && method === 'POST') {
      skillFiles.set(`${body.slug}:SKILL.md`, { content: body.markdown });
      return json({ id: body.slug, key: `company/co-1/${body.slug}`, slug: body.slug }, 201);
    }
    const fileMatch = /^\/api\/companies\/co-1\/skills\/([^/]+)\/files$/.exec(path);
    if (fileMatch && method === 'PATCH') {
      skillFiles.set(`${fileMatch[1]}:${body.path}`, {
        content: body.content,
        executable: body.executable,
      });
      return json({ ok: true });
    }
    if (fileMatch && method === 'GET') {
      const file = skillFiles.get(`${fileMatch[1]}:${url.searchParams.get('path')}`);
      if (!file) return json({ error: 'Skill not found' }, 404);
      return json({ ...file, path: url.searchParams.get('path'), encoding: 'utf8' });
    }
    if (path === '/api/companies/co-1/agent-hires' && method === 'POST')
      return json(
        hireStatus === 'pending_approval'
          ? { agent: { id: id(), status: 'pending_approval' }, approval: { id: id() } }
          : { agent: { id: id(), status: 'idle' } },
        201,
      );
    if (path === '/api/companies/co-1/issues' && method === 'POST') return json({ id: id() }, 201);
    if (method === 'POST' || method === 'PUT' || method === 'PATCH') return json({ id: id() }, 201);
    return json({ ok: true, id: id() });
  });
  vi.stubGlobal('fetch', fetchMock);
  try {
    const harness = createTestHarness({
      manifest,
      capabilities: manifest.capabilities,
      config: {
        companiesDir: tmp,
        templatesPath: resolve('templates'),
        paperclipUrl: 'http://paperclip.test',
      },
    });
    await plugin.definition.setup(harness.ctx);
    // Same params the UI sends after SET_PRESET('studio').
    const preset = JSON.parse(
      await readFile(resolve('templates/presets/studio/preset.meta.json'), 'utf-8'),
    );
    const result = (await harness.performAction('start-provision', {
      companyName: 'Studio',
      presetName: 'studio',
      selectedModules: preset.modules,
      selectedRoles: preset.roles,
      studioGates: { gate1: 'human', gate2: 'human' },
      ...extra,
    })) as { error?: string; warnings?: string[]; bootstrapIssueId?: string };
    const [companyDir] = await readdir(tmp);
    const doc = (name: string) => readFile(join(tmp, companyDir, 'docs', name), 'utf-8');
    const docs = { gates: await doc('studio-gates.md'), matrix: await doc('authority-matrix.md') };
    return { calls, result, skillFiles, docs };
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

describe.each(['pending_approval', 'idle'] as const)(
  'importing the Studio preset starts nothing (CEO hire %s)',
  (hireStatus) => {
    it('creates paused routines, timer-off agents, unassigned issues and no wakes', async () => {
      const { calls, result, skillFiles } = await provisionStudio(hireStatus);
      expect(result.error).toBeUndefined();
      expect(result.bootstrapIssueId).toBeTruthy();

      const routines = calls.filter((c) => c.method === 'POST' && /\/routines$/.test(c.url));
      expect(routines.length).toBeGreaterThan(0);
      for (const r of routines) expect(r.body.status, r.body.title).toBe('paused');

      const hires = calls.filter((c) => c.method === 'POST' && c.url.endsWith('/agent-hires'));
      expect(hires.length).toBe(11);
      for (const h of hires) expect(h.body.runtimeConfig.heartbeat.enabled, h.body.name).toBe(false);

      const issues = calls.filter((c) => c.method === 'POST' && c.url.endsWith('/issues'));
      for (const i of issues) expect(i.body.assigneeAgentId, i.body.title).toBeUndefined();

      const wakes = calls
        .filter((c) => /heartbeat|wakeup|\/approve$|\/watchdog$/.test(c.url))
        .map((c) => `${c.method} ${c.url}`);
      expect(wakes).toEqual([]);
      const issueEdits = calls
        .filter((c) => c.method === 'PATCH' && /\/issues\//.test(c.url))
        .map((c) => `${c.method} ${c.url}`);
      expect(issueEdits).toEqual([]);

      // Every Superpowers support file was written and verified on the host.
      expect(skillFiles.get('systematic-debugging:root-cause-tracing.md')).toBeTruthy();
      expect(skillFiles.get('systematic-debugging:find-polluter.sh')?.executable).toBe(true);
      expect(skillFiles.get('test-driven-development:LICENSE')?.content).toMatch(/MIT License/);
      expect((result.warnings ?? []).filter((w) => /incomplete|Could not reconcile/.test(w))).toEqual([]);
    });
  },
);

describe('operator edits made against an older preview', () => {
  it('keep their text but provision the current gate and authority blocks', async () => {
    const staleMatrix = [
      '# Studio Authority Matrix',
      '',
      '<!-- wizard-managed:authority-status -->',
      '| Status | draft — not approved |',
      '<!-- /wizard-managed:authority-status -->',
      '',
      'Operator boundary: 500 USD per sprint',
      '',
    ].join('\n');
    const staleGates = [
      '# Studio Decision Gates',
      '',
      '<!-- wizard-managed:gate-modes -->',
      '| Gate 1 — Product direction | x | y | `human` |',
      '<!-- /wizard-managed:gate-modes -->',
      '',
      'Operator note kept',
      '',
    ].join('\n');
    const { result, docs, calls } = await provisionStudio('pending_approval', {
      studioGates: { gate1: 'delegated', gate2: 'human' },
      studioAuthority: { version: 'v3', approvedBy: 'Op', approvedAt: '2026-01-01', confirmed: true },
      fileOverrides: {
        'docs/authority-matrix.md': staleMatrix,
        'docs/studio-gates.md': staleGates,
      },
    });
    expect(result.error).toBeUndefined();
    expect(docs.matrix).toContain('| Status | approved |');
    expect(docs.matrix).toContain('| Version | v3 |');
    expect(docs.matrix).toContain('Operator boundary: 500 USD per sprint');
    expect(docs.matrix).not.toContain('draft — not approved');
    expect(docs.gates).toMatch(/Gate 1 — Product direction .*\| `delegated` \|/);
    expect(docs.gates).toMatch(/Gate 2 — Build authorization .*\| `human` \|/);
    expect(docs.gates).toContain('Operator note kept');
    const bootstrap = calls.find(
      (c) => c.method === 'POST' && c.url.endsWith('/issues') && /^Bootstrap/.test(c.body.title),
    );
    expect(bootstrap?.body.description).toContain('Authority matrix: approved v3 by Op');
  });
});
