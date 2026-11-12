import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTestHarness } from '@paperclipai/plugin-sdk/testing';
import manifest from '../src/manifest.js';
import plugin, { syncExistingCompanyRoutines } from '../src/worker.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('opt-in paused routines for existing-company sync', () => {
  const client = () => ({
    listRoutines: vi
      .fn()
      .mockResolvedValue([{ id: 'existing', title: 'Existing audit', status: 'active' }]),
    updateRoutine: vi.fn().mockResolvedValue({}),
    createRoutine: vi.fn().mockResolvedValue({ id: 'new-routine' }),
    createRoutineTrigger: vi.fn().mockResolvedValue({}),
    getRoutine: vi.fn().mockResolvedValue({ triggers: [] }),
  });
  const routines = [
    { title: 'New audit', assignTo: 'ceo', schedule: '0 9 * * 1' },
    { title: 'Existing audit', assignTo: 'ceo' },
  ];

  it('creates new routines paused and preserves the status of existing ones', async () => {
    const c = client();
    await syncExistingCompanyRoutines({
      client: c,
      companyId: 'co',
      ceoAgentId: 'ceo',
      teamAgentIds: {},
      routines,
      newRoutineStatus: 'paused',
      log: vi.fn(),
    });
    expect(c.createRoutine.mock.calls[0][1].status).toBe('paused');
    expect(c.updateRoutine.mock.calls[0][1].status).toBe('active');
  });

  it('keeps legacy active status without the opt-in', async () => {
    const c = client();
    await syncExistingCompanyRoutines({
      client: c,
      companyId: 'co',
      ceoAgentId: 'ceo',
      teamAgentIds: {},
      routines,
      log: vi.fn(),
    });
    expect(c.createRoutine.mock.calls[0][1].status).toBe('active');
  });
});

async function writeTemplates(templatesPath: string, provisioning?: Record<string, unknown>) {
  const roleDir = join(templatesPath, 'roles', 'ceo');
  await mkdir(roleDir, { recursive: true });
  await writeFile(join(roleDir, 'role.meta.json'), JSON.stringify({ name: 'ceo', base: true }));
  await writeFile(join(roleDir, 'AGENTS.md'), '# ceo\n');
  const modDir = join(templatesPath, 'modules', 'watch');
  await mkdir(modDir, { recursive: true });
  await writeFile(
    join(modDir, 'module.meta.json'),
    JSON.stringify({
      name: 'watch',
      issues: [{ title: 'Watch things', assignTo: 'ceo' }],
      routines: [{ title: 'Watch routine', assignTo: 'ceo', schedule: '0 */3 * * *' }],
    }),
  );
  const presetDir = join(templatesPath, 'presets', 'idle');
  await mkdir(presetDir, { recursive: true });
  await writeFile(
    join(presetDir, 'preset.meta.json'),
    JSON.stringify({
      name: 'idle',
      description: 'test',
      roles: [],
      modules: ['watch'],
      ...(provisioning ? { provisioning } : {}),
    }),
  );
}

async function provision(provisioning?: Record<string, unknown>) {
  const tmp = await mkdtemp(join(tmpdir(), 'company-wizard-idle-'));
  const templatesPath = join(tmp, 'templates');
  await writeTemplates(templatesPath, provisioning);
  const calls: Array<{ method: string; url: string; body: any }> = [];
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method || 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, url, body });
    const json = (value: unknown, status = 200) =>
      new Response(JSON.stringify(value), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    if (url.endsWith('/api/companies') && method === 'GET') return json([]);
    if (url.endsWith('/api/instance/settings/experimental'))
      return json({ enableIsolatedWorkspaces: false });
    if (url.endsWith('/api/companies') && method === 'POST')
      return json({ id: 'co-1', name: 'Acme' }, 201);
    if (url.endsWith('/api/companies/co-1/skills') && method === 'GET') return json([]);
    if (url.endsWith('/api/companies/co-1/issues') && method === 'POST')
      return json({ id: body.title.startsWith('Bootstrap ') ? 'issue-bootstrap' : 'issue-x' }, 201);
    // An already-approved CEO: legacy provisioning would assign and wake it.
    if (url.endsWith('/api/companies/co-1/agent-hires') && method === 'POST')
      return json({ agent: { id: 'agent-ceo', status: 'idle' } }, 201);
    if (url.endsWith('/api/companies/co-1/routines') && method === 'POST')
      return json({ id: 'routine-1' }, 201);
    return json({ ok: true, id: 'x', key: 'x', slug: 'x' });
  });
  vi.stubGlobal('fetch', fetchMock);
  try {
    const harness = createTestHarness({
      manifest,
      capabilities: manifest.capabilities,
      config: { companiesDir: tmp, templatesPath, paperclipUrl: 'http://paperclip.test' },
    });
    await plugin.definition.setup(harness.ctx);
    const result = (await harness.performAction('start-provision', {
      companyName: 'Acme',
      presetName: 'idle',
    })) as { error?: string; bootstrapIssueId?: string; companyDir?: string };
    expect(result.error).toBeUndefined();
    const bootstrapMd = await readFile(join(tmp, 'Acme', 'BOOTSTRAP.md'), 'utf-8').catch(
      () => '',
    );
    return { calls, result, bootstrapMd };
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

describe('idle provisioning end to end (mocked host)', () => {
  const find = (calls: any[], method: string, suffix: string) =>
    calls.filter((c) => c.method === method && c.url.endsWith(suffix));

  it('creates paused routines, a timer-off CEO, and an unassigned bootstrap without watchdog', async () => {
    const { calls, bootstrapMd } = await provision({
      routineStatus: 'paused',
      ceoHeartbeat: false,
      bootstrap: 'deferred',
      issueStatus: 'backlog',
    });
    expect(find(calls, 'POST', '/routines')[0].body.status).toBe('paused');
    const ceoHire = find(calls, 'POST', '/agent-hires')[0].body;
    expect(ceoHire.runtimeConfig.heartbeat.enabled).toBe(false);
    const bootstrap = find(calls, 'POST', '/issues').find((c) =>
      c.body.title.startsWith('Bootstrap '),
    );
    expect(bootstrap.body).not.toHaveProperty('assigneeAgentId');
    expect(
      calls.some((c) => c.method === 'PUT' && c.url.endsWith('/documents/company-wizard-bootstrap')),
    ).toBe(true);
    expect(calls.some((c) => c.url.endsWith('/watchdog'))).toBe(false);
    expect(calls.some((c) => /\/heartbeat|\/wakeup/.test(c.url))).toBe(false);
    expect(bootstrapMd).toContain('## Idle Activation Policy');
    expect(bootstrapMd).toContain('- **status**: backlog');
    expect(bootstrapMd).toContain('- **status**: paused');
  });

  it('keeps legacy behavior for a preset without the provisioning key', async () => {
    const { calls, bootstrapMd } = await provision();
    expect(find(calls, 'POST', '/routines')[0].body.status).toBe('active');
    const ceoHire = find(calls, 'POST', '/agent-hires')[0].body;
    expect(ceoHire.runtimeConfig.heartbeat.enabled).toBe(true);
    const bootstrap = find(calls, 'POST', '/issues').find((c) =>
      c.body.title.startsWith('Bootstrap '),
    );
    expect(bootstrap.body.assigneeAgentId).toBe('agent-ceo');
    expect(calls.some((c) => c.url.endsWith('/watchdog'))).toBe(true);
    expect(bootstrapMd).toContain('## Provisioning Steps');
    expect(bootstrapMd).not.toContain('Idle Activation Policy');
    expect(bootstrapMd).not.toContain('- **status**:');
  });
});
