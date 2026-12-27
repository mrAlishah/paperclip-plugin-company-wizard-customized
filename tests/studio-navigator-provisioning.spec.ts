import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTestHarness } from '@paperclipai/plugin-sdk/testing';
import manifest from '../src/manifest';
import plugin from '../src/worker';

afterEach(() => vi.unstubAllGlobals());
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

type Call = { method: string; path: string; body: any };

/** Provider-free fake Paperclip host: records every call, runs no model. */
function stubHost(agents: any[] = []) {
  const calls: Call[] = [];
  const issues = new Map<string, any>();
  const docs = new Map<string, any>();
  const routines = new Map<string, any>();
  let n = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: any, init: any) => {
      const url = new URL(String(input), 'http://host.test');
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      const path = url.pathname;
      calls.push({ method, path, body });
      if (path === '/api/companies' && method === 'GET') return json([]);
      if (path === '/api/companies' && method === 'POST')
        return json({ id: 'new-co', name: body.name });
      if (path === '/api/companies/existing')
        return json({ id: 'existing', name: 'Existing', requireBoardApprovalForNewAgents: true });
      if (path === '/api/companies/new-co' && method === 'GET')
        return json({ id: 'new-co', name: 'Studio', requireBoardApprovalForNewAgents: true });
      if (path.endsWith('/settings/experimental')) return json({ enableIsolatedWorkspaces: false });
      if (path.endsWith('/agents') && method === 'GET') return json(agents);
      if (path.endsWith('/agent-hires') && method === 'POST')
        return json(
          { agent: { id: `agent-${body.metadata?.templateRole ?? ++n}`, status: 'idle' } },
          201,
        );
      if (path.endsWith('/routines') && method === 'GET') return json([...routines.values()]);
      if (path.endsWith('/routines') && method === 'POST') {
        const id = `routine-${routines.size + 1}`;
        routines.set(id, { id, ...body });
        return json({ id }, 201);
      }
      if (path.endsWith('/issues') && method === 'POST') {
        const id = `issue-${issues.size + 1}`;
        issues.set(id, {
          id,
          companyId: 'new-co',
          ...body,
          assigneeAgentId: body.assigneeAgentId ?? null,
        });
        return json({ id, identifier: `PAP-${issues.size}` }, 201);
      }
      const issueMatch = path.match(/^\/api\/issues\/([^/]+)$/);
      if (issueMatch && method === 'GET') return json(issues.get(issueMatch[1]));
      if (issueMatch && method === 'PATCH') {
        Object.assign(issues.get(issueMatch[1]), body);
        return json(issues.get(issueMatch[1]));
      }
      const docMatch = path.match(/^\/api\/issues\/([^/]+)\/documents\/([^/]+)$/);
      if (docMatch && method === 'PUT') {
        docs.set(`${docMatch[1]}:${docMatch[2]}`, { ...body, latestRevisionId: 'r1' });
        return json({ ok: true });
      }
      if (docMatch && method === 'GET') {
        const doc = docs.get(`${docMatch[1]}:${docMatch[2]}`);
        return doc ? json(doc) : json({ error: 'not found' }, 404);
      }
      if (/\/api\/agents\/[^/]+$/.test(path) && method === 'GET')
        return json({
          id: path.split('/').pop(),
          companyId: 'new-co',
          role: 'ceo',
          status: 'idle',
        });
      if (/\/issues\/[^/]+\/watchdog$/.test(path) && method === 'GET') return json(null);
      if (/\/(projects|skills|plugins)$/.test(path) && method === 'GET') return json([]);
      if (path.endsWith('/skills') && method === 'POST')
        return json({ id: `skill-${body.slug}`, key: `c/${body.slug}`, slug: body.slug }, 201);
      return json({ id: `fixture-${++n}`, ...body });
    }),
  );
  return { calls };
}

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), 'studio-nav-'));
  const harness = createTestHarness({
    manifest,
    capabilities: manifest.capabilities,
    config: { companiesDir: dir, paperclipUrl: `http://nav-${Math.random()}.test` },
  });
  await plugin.definition.setup(harness.ctx);
  return { harness, dir };
}

const ceo = {
  id: 'ceo-existing',
  role: 'ceo',
  status: 'idle',
  companyId: 'existing',
  adapterType: 'codex_local',
  adapterConfig: {},
  metadata: { templateRole: 'ceo' },
};
const navAgent = (id: string, extra: any = {}) => ({
  id,
  name: 'Studio Navigator',
  title: 'Studio Navigator',
  role: 'general',
  status: 'idle',
  companyId: 'existing',
  adapterType: 'codex_local',
  adapterConfig: { model: 'operator-model', modelReasoningEffort: 'high' },
  runtimeConfig: { aiConnection: { grantId: 'g1' } },
  metadata: {},
  ...extra,
});
const baseParams = {
  presetName: 'studio',
  selectedModules: [],
  selectedRoles: ['studio-navigator'],
  ceoAdapter: { type: 'codex_local', model: '', cwd: '' },
};
const hires = (calls: Call[]) =>
  calls.filter((c) => c.path.endsWith('/agent-hires') && c.method === 'POST');
const navHires = (calls: Call[]) =>
  hires(calls).filter((c) => c.body.metadata?.templateRole === 'studio-navigator');
const patchesTo = (calls: Call[], id: string) =>
  calls.filter((c) => c.path === `/api/agents/${id}` && c.method === 'PATCH');
const wakes = (calls: Call[]) =>
  calls.filter((c) => /heartbeat|wakeup|\/invoke$/.test(c.path) && c.method === 'POST');

async function provision(agents: any[], extra: any = {}) {
  const host = stubHost(agents);
  const { harness, dir } = await setup();
  try {
    const result: any = await harness.performAction('start-provision', {
      companyName: 'Existing',
      existingCompanyId: 'existing',
      ...baseParams,
      ...extra,
    });
    return { host, result };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe('Studio Navigator provisioning and identity', () => {
  it('fresh company: hires one Navigator with the safe defaults and wakes nothing', async () => {
    const host = stubHost();
    const { harness, dir } = await setup();
    try {
      const result: any = await harness.performAction('start-provision', {
        companyName: 'Studio',
        ...baseParams,
        selectedRoles: ['studio-navigator', 'product-owner'],
      });
      expect(result.error).toBeUndefined();
      const nav = navHires(host.calls);
      expect(nav).toHaveLength(1);
      expect(nav[0].body).toMatchObject({
        name: 'Studio Navigator',
        reportsTo: null,
        permissions: { canCreateAgents: false, canCreateSkills: false },
        runtimeConfig: { heartbeat: { enabled: false, maxConcurrentRuns: 1 } },
      });
      expect(nav[0].body.adapterConfig.timeoutSec).toBe(600);
      expect(nav[0].body.desiredSkills ?? []).toEqual([]);
      expect(nav[0].body.adapterConfig.dangerouslyBypassApprovalsAndSandbox).toBeFalsy();
      const qa = hires(host.calls).find((c) => c.body.metadata?.templateRole === 'product-owner');
      expect(qa?.body.reportsTo).toBe('agent-ceo');
      expect(qa?.body.adapterConfig.timeoutSec).toBe(600);
      expect(qa?.body.permissions).toEqual({ canCreateAgents: false, canCreateSkills: false });
      expect(wakes(host.calls)).toEqual([]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('is optional: a studio run without the role hires no Navigator', async () => {
    const host = stubHost();
    const { harness, dir } = await setup();
    try {
      const result: any = await harness.performAction('start-provision', {
        companyName: 'Studio',
        ...baseParams,
        selectedRoles: [],
      });
      expect(result.error).toBeUndefined();
      expect(navHires(host.calls)).toHaveLength(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('existing managed Navigator (marker): reused, no duplicate, native settings untouched', async () => {
    const managed = navAgent('nav-1', { metadata: { templateRole: 'studio-navigator' } });
    const { host, result } = await provision([ceo, managed]);
    expect(result.error).toBeUndefined();
    expect(navHires(host.calls)).toHaveLength(0);
    for (const patch of patchesTo(host.calls, 'nav-1')) {
      expect(patch.body).not.toHaveProperty('adapterConfig');
      expect(patch.body).not.toHaveProperty('runtimeConfig');
      expect(patch.body).not.toHaveProperty('permissions');
      expect(patch.body).not.toHaveProperty('reportsTo');
    }
    expect(wakes(host.calls)).toEqual([]);
  });

  it('manually created Navigator: not adopted by name, no duplicate, warned, untouched', async () => {
    const { host, result } = await provision([ceo, navAgent('manual-1')]);
    expect(result.error).toBeUndefined();
    expect(navHires(host.calls)).toHaveLength(0);
    expect(patchesTo(host.calls, 'manual-1')).toEqual([]);
    expect(JSON.stringify(result.warnings ?? [])).toMatch(/name alone is not proof/);
    expect(JSON.stringify(result.warnings ?? [])).toMatch(/manual-1/);
  });

  it('explicit adoption: the manual agent is marked, keeps identity, model, effort and connection', async () => {
    const { host, result } = await provision([ceo, navAgent('manual-1')], {
      adoptAgents: { 'studio-navigator': 'manual-1' },
    });
    expect(result.error).toBeUndefined();
    expect(navHires(host.calls)).toHaveLength(0);
    const patches = patchesTo(host.calls, 'manual-1');
    expect(patches.some((p) => p.body.metadata?.templateRole === 'studio-navigator')).toBe(true);
    for (const patch of patches) {
      for (const key of [
        'adapterConfig',
        'runtimeConfig',
        'permissions',
        'reportsTo',
        'name',
        'adapterType',
      ])
        expect(patch.body).not.toHaveProperty(key);
    }
    expect(wakes(host.calls)).toEqual([]);
  });

  it('ambiguous identity: several look-alikes or several marked agents are listed and left untouched', async () => {
    const lookalikes = await provision([ceo, navAgent('u1'), navAgent('u2')]);
    expect(navHires(lookalikes.host.calls)).toHaveLength(0);
    expect(patchesTo(lookalikes.host.calls, 'u1')).toEqual([]);
    expect(patchesTo(lookalikes.host.calls, 'u2')).toEqual([]);
    expect(JSON.stringify(lookalikes.result.warnings ?? [])).toMatch(/u1, u2/);

    const marked = ['m1', 'm2'].map((id) =>
      navAgent(id, { metadata: { templateRole: 'studio-navigator' } }),
    );
    const dupes = await provision([ceo, ...marked]);
    expect(navHires(dupes.host.calls)).toHaveLength(0);
    expect(patchesTo(dupes.host.calls, 'm1')).toEqual([]);
    expect(JSON.stringify(dupes.result.warnings ?? [])).toMatch(/Several agents are marked/);
  });

  it('does not adopt unrelated agents: a different name or role still gets a fresh Navigator', async () => {
    const { host } = await provision([
      ceo,
      navAgent('o1', { name: 'Navigator Bot', title: 'Navigator Bot' }),
      navAgent('o2', { role: 'engineer' }),
    ]);
    expect(navHires(host.calls)).toHaveLength(1);
    expect(patchesTo(host.calls, 'o1')).toEqual([]);
    expect(patchesTo(host.calls, 'o2')).toEqual([]);
  });

  it('repeated provisioning converges: a run that hired the Navigator is reused by the next run', async () => {
    const first = await provision([ceo]);
    expect(navHires(first.host.calls)).toHaveLength(1);
    const hired = navHires(first.host.calls)[0].body;
    const asHired = {
      ...navAgent('agent-studio-navigator', { metadata: hired.metadata }),
      adapterConfig: hired.adapterConfig,
      runtimeConfig: hired.runtimeConfig,
    };
    const second = await provision([ceo, asHired]);
    expect(navHires(second.host.calls)).toHaveLength(0);
  });
});
