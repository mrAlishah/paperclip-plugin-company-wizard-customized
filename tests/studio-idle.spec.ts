import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createTestHarness } from '@paperclipai/plugin-sdk/testing';
import manifest from '../src/manifest.js';
import plugin from '../src/worker.js';
import { restoreStudioState } from '../src/logic/studio-state.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

type Call = { method: string; url: string; body: any; authorization: string | null };
const BOARD_KEY = 'test-board-key-secret';
// Browser board keys are only sent over HTTPS or loopback HTTP.
const BEARER_ORIGIN = 'http://127.0.0.1:3100';

/** Stateful mock host: enough of the Paperclip API for a full new-company provision. */
async function provisionStudio(
  hireStatus: 'pending_approval' | 'idle',
  extra: Record<string, unknown> = {},
  host: {
    company?: Record<string, unknown>;
    route?: (path: string, method: string, body: any, query: URLSearchParams) => unknown;
    /** "bearer" provisions with a browser board key ("Use current login") instead of no auth. */
    auth?: 'cookie' | 'bearer';
    /** Body Paperclip returns with its 409 for a routine assigned to a pending agent. */
    routineConflict?: unknown;
  } = {},
) {
  const tmp = await mkdtemp(join(tmpdir(), 'studio-idle-'));
  const calls: Call[] = [];
  const skillFiles = new Map<string, { content: string; executable?: boolean }>();
  let seq = 0;
  const company: Record<string, unknown> = { id: 'co-1', name: 'Studio', ...host.company };
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const path = url.pathname;
    const method = init?.method || 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({
      method,
      url: path + url.search,
      body,
      authorization: new Headers(init?.headers).get('authorization'),
    });
    const json = (value: unknown, status = 200) =>
      new Response(JSON.stringify(value), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    const id = () => `id-${++seq}`;
    const routed = host.route?.(path, method, body, url.searchParams);
    if (routed !== undefined) return json(routed);
    if (path === '/api/cli-auth/me') return json({ user: { id: 'board-a', name: 'Board' } });
    if (method === 'GET' && /\/(projects|agents|routines|issues)$/.test(path)) return json([]);
    if (path === '/api/companies' && method === 'GET') return json([]);
    if (path === '/api/instance/settings/experimental')
      return json({ enableIsolatedWorkspaces: false });
    if (path === '/api/companies' && method === 'POST')
      return json({ id: 'co-1', name: 'Studio', issuePrefix: 'STU' }, 201);
    if (path === '/api/companies/co-1' && method === 'PATCH') {
      Object.assign(company, body);
      return json(company);
    }
    if (path === '/api/companies/co-1' && method === 'GET') return json(company);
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
    // Paperclip: "Cannot assign routines to pending approval agents".
    if (path === '/api/companies/co-1/routines' && method === 'POST' && hireStatus === 'pending_approval' && body.assigneeAgentId)
      return json(
        host.routineConflict ?? {
          error: `Cannot assign routines to pending approval agents ${BOARD_KEY}`,
          code: 'agent_not_assignable',
        },
        409,
      );
    if (path === '/api/companies/co-1/issues' && method === 'POST')
      return json({ id: id(), companyId: 'co-1', ...body }, 201);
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
        paperclipUrl: host.auth === 'bearer' ? BEARER_ORIGIN : 'http://paperclip.test',
      },
    });
    await plugin.definition.setup(harness.ctx);
    // Same params the UI sends after SET_PRESET('studio').
    const preset = JSON.parse(
      await readFile(resolve('templates/presets/studio/preset.meta.json'), 'utf-8'),
    );
    const bearer = host.auth === 'bearer';
    const result = (await harness.performAction(
      'start-provision',
      {
        companyName: 'Studio',
        presetName: 'studio',
        selectedModules: preset.modules,
        selectedRoles: preset.roles,
        studioGates: { gate1: 'human', gate2: 'human' },
        ...(bearer ? { credentials: { origin: BEARER_ORIGIN, token: BOARD_KEY } } : {}),
        ...extra,
      },
      bearer ? { actor: { type: 'user', userId: 'board-a' } } : undefined,
    )) as { error?: string; warnings?: string[]; bootstrapIssueId?: string };
    const [companyDir] = await readdir(tmp);
    const doc = (name: string) => readFile(join(tmp, companyDir, 'docs', name), 'utf-8');
    const docs = companyDir
      ? { gates: await doc('studio-gates.md'), matrix: await doc('authority-matrix.md') }
      : null;
    return { calls, result, skillFiles, docs, logs: harness.logs };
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
      const created = new Set(routines.filter((r) => r.body.assigneeAgentId === undefined).map((r) => r.body.title));
      if (hireStatus === 'pending_approval') {
        // Every routine still exists, paused and unassigned, with a warning naming its role.
        expect(created.size).toBe(5);
        expect((result.warnings ?? []).filter((w) => /created paused without an assignee/.test(w))).toHaveLength(5);
      } else expect(created.size).toBe(0);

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

      // Hire approval is required (and confirmed) before the first skill, issue or hire write.
      const approval = calls.findIndex(
        (c) => c.method === 'PATCH' && c.url === '/api/companies/co-1' && c.body.requireBoardApprovalForNewAgents === true,
      );
      const firstWrite = calls.findIndex(
        (c) => c.method !== 'GET' && /\/(skills|issues|agent-hires)/.test(c.url),
      );
      expect(approval).toBeGreaterThan(-1);
      expect(approval).toBeLessThan(firstWrite);

      // The Studio state travels with native export as a Board Operations issue document.
      const stateDoc = calls.find((c) => c.method === 'PUT' && c.url.endsWith('/documents/company-wizard-studio'));
      const state = restoreStudioState(stateDoc?.body.body);
      expect(state?.warnings).toEqual([]);
      expect(state?.gates).toEqual({ gate1: 'human', gate2: 'human' });
      expect(state?.authority).toBeNull();
      expect(Object.keys(state?.files ?? {})).toEqual(expect.arrayContaining(['docs/authority-matrix.md', 'docs/studio-gates.md']));
    });
  },
);

describe('Studio provisioning with a browser board key ("Use current login")', () => {
  const routinePosts = (calls: Call[]) =>
    calls.filter((c) => c.method === 'POST' && c.url === '/api/companies/co-1/routines');
  const expectNoKeyLeak = (result: unknown, logs: unknown) => {
    expect(JSON.stringify(result)).not.toContain(BOARD_KEY);
    expect(JSON.stringify(logs)).not.toContain(BOARD_KEY);
  };

  it('creates exactly five routines paused and unassigned, and starts nothing', async () => {
    const { calls, result, logs } = await provisionStudio('pending_approval', {}, { auth: 'bearer' });
    expect(result.error).toBeUndefined();
    expect(calls.filter((c) => c.method !== 'GET' || c.url.startsWith('/api/companies')).every(
      (c) => c.authorization === `Bearer ${BOARD_KEY}`,
    )).toBe(true);

    const posts = routinePosts(calls);
    const assigned = posts.filter((p) => p.body.assigneeAgentId !== undefined);
    const unassigned = posts.filter((p) => p.body.assigneeAgentId === undefined);
    // One refused assigned attempt, then the supported paused/unassigned fallback, per routine.
    expect(assigned).toHaveLength(5);
    expect(unassigned.map((p) => p.body.title).sort()).toEqual(
      [
        'Auto-assign unassigned issues',
        'Backlog grooming',
        'Dependency audit',
        'Release readiness check',
        'Stall detection',
      ],
    );
    for (const p of posts) expect(p.body.status, p.body.title).toBe('paused');
    // Schedules are attached to the paused routines; nothing is run or woken.
    expect(calls.filter((c) => c.method === 'POST' && /\/routines\/[^/]+\/triggers$/.test(c.url))).toHaveLength(5);
    expect(calls.filter((c) => /heartbeat|wakeup|\/run$|\/runs$|\/approve$|\/watchdog$/.test(c.url))).toEqual([]);

    const warnings = result.warnings ?? [];
    expect(warnings.filter((w) => /created paused without an assignee/.test(w))).toHaveLength(5);
    expect(warnings.filter((w) => /Could not create routine/.test(w))).toEqual([]);
    expectNoKeyLeak(result, logs);
  });

  it.each([
    ['an unrelated 409 code', { error: `Routine conflict ${BOARD_KEY}`, code: 'routine_conflict' }],
    ['a 409 without a code', { error: `Cannot assign routines ${BOARD_KEY}` }],
    ['a malformed 409 code', { error: 'x', code: `agent_not_assignable ${BOARD_KEY}` }],
  ])('does not retry %s and reports every missing routine', async (_name, routineConflict) => {
    const { calls, result, logs } = await provisionStudio(
      'pending_approval',
      {},
      { auth: 'bearer', routineConflict },
    );
    expect(result.error).toBeUndefined();
    const posts = routinePosts(calls);
    expect(posts).toHaveLength(5);
    for (const p of posts) expect(p.body.assigneeAgentId, p.body.title).toBeTruthy();
    expect(calls.filter((c) => /\/triggers$/.test(c.url))).toEqual([]);
    const missing = (result.warnings ?? []).filter((w) => /Could not create routine/.test(w));
    expect(missing).toHaveLength(5);
    for (const w of missing) expect(w).toMatch(/Paperclip bearer request failed \(409( routine_conflict)?\)/);
    expectNoKeyLeak(result, logs);
  });
});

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
    if (!docs) throw new Error('no provisioned docs');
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

describe('Studio hire approval preflight (existing company)', () => {
  it('refuses a company whose new agents skip board approval, before writing anything', async () => {
    const { calls, result, docs } = await provisionStudio('idle', { existingCompanyId: 'co-1' });
    expect(result.error).toMatch(/Require board approval for new agents/);
    expect(calls.filter((c) => c.method !== 'GET').map((c) => `${c.method} ${c.url}`)).toEqual([]);
    expect(docs).toBeNull();
  });
});

describe('existing company with hires awaiting approval', () => {
  it('is refused before any write, because Paperclip freezes pending agents', async () => {
    const { calls, result, docs } = await provisionStudio('pending_approval', { existingCompanyId: 'co-1' }, {
      company: { requireBoardApprovalForNewAgents: true },
      route: (path, method) =>
        path === '/api/companies/co-1/agents' && method === 'GET'
          ? [{ id: 'a-1', name: 'CEO', status: 'pending_approval' }, { id: 'a-2', name: 'QA', status: 'paused' }]
          : undefined,
    });
    expect(result.error).toMatch(/1 agent\(s\) await hire approval \(CEO\)/);
    expect(calls.filter((c) => c.method !== 'GET')).toEqual([]);
    expect(docs).toBeNull();
  });
});

describe('re-running the Studio on an existing company', () => {
  const block = (dir: string) =>
    `<!-- wizard-managed:bootstrap -->\n# Bootstrap\n\nFiles: ${dir}\n<!-- /wizard-managed:bootstrap -->\n`;
  const manifest = {
    pluginVersion: '0.0.0',
    preset: 'studio',
    modules: [],
    roles: [],
    routineTitles: [],
    generatedFilePaths: {},
    updatedAt: '2026-11-11T00:00:00Z',
    bootstrapIssueId: 'boot-1',
  };
  const existingHost = (bootstrap: Record<string, unknown>) => ({
    company: { requireBoardApprovalForNewAgents: true },
    route: (path: string, method: string) => {
      if (path === '/api/companies/co-1/issues' && method === 'GET')
        return [{ id: 'bo-1', companyId: 'co-1', title: 'Board Operations' }];
      if (path === '/api/issues/bo-1/documents/company-wizard-manifest' && method === 'GET')
        return { companyId: 'co-1', issueId: 'bo-1', body: JSON.stringify(manifest) };
      if (path === '/api/issues/boot-1' && method === 'GET') return bootstrap;
      return undefined;
    },
  });

  it('reuses the recorded bootstrap issue and refreshes only the Wizard block', async () => {
    const description = `Operator note: wait for the budget.\n\n${block('/old/StudioSmoke')}`;
    const { calls, result } = await provisionStudio(
      'pending_approval',
      { existingCompanyId: 'co-1' },
      existingHost({ id: 'boot-1', identifier: 'STU-3', companyId: 'co-1', status: 'todo', description }),
    );
    expect(result.error).toBeUndefined();
    expect(result.bootstrapIssueId).toBe('boot-1');
    expect(calls.filter((c) => c.method === 'POST' && /^Bootstrap/.test(c.body?.title ?? ''))).toEqual([]);
    const patch = calls.find((c) => c.method === 'PATCH' && c.url === '/api/issues/boot-1');
    expect(patch?.body.description).toMatch(/^Operator note: wait for the budget\.\n\n<!-- wizard-managed:bootstrap -->/);
    expect(patch?.body.description).not.toContain('/old/StudioSmoke');
    expect(patch?.body.description).toContain('Studio Decision Gates');
  });

  it('leaves a bootstrap issue without Wizard markers unchanged and says so', async () => {
    const { calls, result } = await provisionStudio(
      'pending_approval',
      { existingCompanyId: 'co-1' },
      existingHost({ id: 'boot-1', identifier: 'STU-3', companyId: 'co-1', status: 'todo', description: '# Bootstrap\n\nFiles: /old\n' }),
    );
    expect(result.error).toBeUndefined();
    expect(calls.filter((c) => c.method === 'PATCH' && c.url === '/api/issues/boot-1')).toEqual([]);
    expect(result.warnings?.join('\n')).toMatch(/STU-3 has no Wizard-managed block/);
  });

  it('after an import, reuses the imported Wizard-marked bootstrap issue instead of the source one', async () => {
    const host = existingHost({ id: 'boot-1', companyId: 'source-co', status: 'todo', description: block('/src') });
    const { calls, result } = await provisionStudio('pending_approval', { existingCompanyId: 'co-1' }, {
      ...host,
      route: (path, method, body, query) => {
        if (path === '/api/companies/co-1/issues' && method === 'GET' && query.get('q') === 'Bootstrap')
          return [
            { id: 'plain', companyId: 'co-1', title: 'Bootstrap notes', status: 'todo' },
            { id: 'boot-imp', companyId: 'co-1', title: 'Bootstrap Source', status: 'todo' },
          ];
        if (path === '/api/issues/plain' && method === 'GET')
          return { id: 'plain', companyId: 'co-1', status: 'todo', description: 'operator notes' };
        if (path === '/api/issues/boot-imp' && method === 'GET')
          return { id: 'boot-imp', identifier: 'IMP-3', companyId: 'co-1', status: 'todo', description: block('/src/Source') };
        return host.route(path, method);
      },
    });
    expect(result.error).toBeUndefined();
    expect(result.bootstrapIssueId).toBe('boot-imp');
    expect(calls.filter((c) => c.method === 'POST' && /^Bootstrap/.test(c.body?.title ?? ''))).toEqual([]);
    const patch = calls.find((c) => c.method === 'PATCH' && c.url === '/api/issues/boot-imp');
    expect(patch?.body.description).not.toContain('/src/Source');
    expect(calls.some((c) => c.method === 'PATCH' && /\/issues\/(plain|boot-1)$/.test(c.url))).toBe(false);
  });

  it('creates a new bootstrap issue when the recorded one is done', async () => {
    const { calls, result } = await provisionStudio(
      'pending_approval',
      { existingCompanyId: 'co-1' },
      existingHost({ id: 'boot-1', companyId: 'co-1', status: 'done', description: block('/old') }),
    );
    expect(result.error).toBeUndefined();
    expect(result.bootstrapIssueId).not.toBe('boot-1');
    expect(calls.filter((c) => c.method === 'POST' && /^Bootstrap/.test(c.body?.title ?? '')).length).toBe(1);
  });
});
