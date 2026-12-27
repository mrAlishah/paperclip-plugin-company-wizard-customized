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

function stubHost(options: { existing?: { agents: any[]; routines: any[] } } = {}) {
  const calls: Call[] = [];
  const docs = new Map<string, any>();
  const issues = new Map<string, any>();
  const routines = new Map<string, any>();
  for (const r of options.existing?.routines ?? []) routines.set(r.id, r);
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
      if (path.endsWith('/agents') && method === 'GET') return json(options.existing?.agents ?? []);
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
      if (/\/api\/routines\/[^/]+$/.test(path) && method === 'PATCH') {
        const id = path.split('/').pop()!;
        Object.assign(routines.get(id), body);
        return json(routines.get(id));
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
      if (/\/heartbeat\/invoke$|\/wakeup$/.test(path))
        return json({ id: 'run-1', status: 'queued' });
      return json({ id: `fixture-${++n}`, ...body });
    }),
  );
  return { calls, docs, issues, routines };
}

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), 'studio-idle-'));
  const harness = createTestHarness({
    manifest,
    capabilities: manifest.capabilities,
    config: { companiesDir: dir, paperclipUrl: `http://idle-${Math.random()}.test` },
  });
  await plugin.definition.setup(harness.ctx);
  return { harness, dir };
}

const wakes = (calls: Call[]) =>
  calls.filter((c) => /heartbeat|wakeup|\/invoke$/.test(c.path) && c.method === 'POST');

describe('studio idle provisioning', () => {
  it('provisions a fresh studio company with no assignment, wake or permission bypass', async () => {
    const host = stubHost();
    const { harness, dir } = await setup();
    try {
      const result: any = await harness.performAction('start-provision', {
        companyName: 'Studio',
        presetName: 'studio',
        selectedModules: [],
        selectedRoles: [],
        ceoAdapter: { type: 'codex_local', model: '', cwd: '' },
      });
      expect(result.error).toBeUndefined();

      const routinePosts = host.calls.filter(
        (c) => c.path.endsWith('/routines') && c.method === 'POST',
      );
      expect(routinePosts.length).toBeGreaterThan(0);
      for (const post of routinePosts) {
        expect(post.body.status).toBe('paused');
        expect(post.body.assigneeAgentId).toBeUndefined();
      }
      expect(routinePosts.map((p) => p.body.title)).toContain('Release readiness check');
      expect(host.calls.some((c) => c.path.endsWith('/triggers') && c.method === 'POST')).toBe(
        true,
      );

      const hires = host.calls.filter((c) => c.path.endsWith('/agent-hires'));
      const ceoHire = hires.find((h) => h.body.metadata?.templateRole === 'ceo')!;
      expect(ceoHire.body.runtimeConfig.heartbeat.enabled).toBe(false);
      for (const hire of hires) {
        expect(hire.body.adapterConfig.dangerouslyBypassApprovalsAndSandbox).toBeUndefined();
        expect(hire.body.adapterConfig.dangerouslySkipPermissions).toBeUndefined();
      }

      for (const issue of host.issues.values()) expect(issue.assigneeAgentId).toBeNull();
      expect(
        host.calls.filter((c) => /^\/api\/issues\/[^/]+$/.test(c.path) && c.method === 'PATCH'),
      ).toEqual([]);
      expect(host.calls.some((c) => c.path.endsWith('/watchdog') && c.method === 'PUT')).toBe(
        false,
      );
      expect(wakes(host.calls)).toEqual([]);

      const binding = [...host.docs.entries()].find(([k]) =>
        k.endsWith(':company-wizard-bootstrap'),
      );
      const parsed = JSON.parse(binding![1].body);
      expect(parsed.handoff.routines.length).toBe(routinePosts.length);
      expect(parsed.handoff.issueIds.length).toBeGreaterThan(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('hands owners over only on explicit start and keeps routines paused', async () => {
    const host = stubHost();
    const { harness, dir } = await setup();
    try {
      const result: any = await harness.performAction('start-provision', {
        companyName: 'Studio',
        presetName: 'studio',
        selectedModules: [],
        selectedRoles: [],
        ceoAdapter: { type: 'codex_local', model: '', cwd: '' },
      });
      const bootstrapId = result.bootstrapIssueId;
      expect(bootstrapId).toBeTruthy();
      const started: any = await harness.performAction('start-bootstrap', {
        targetCompanyId: 'new-co',
        agentId: 'agent-ceo',
        issueId: bootstrapId,
      });
      expect(started.error).toBeUndefined();
      expect(started.started).toBe(true);
      for (const routine of host.routines.values()) {
        expect(routine.status).toBe('paused');
        expect(routine.assigneeAgentId).toBeTruthy();
      }
      expect(host.issues.get(bootstrapId).assigneeAgentId).toBe('agent-ceo');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('an existing company rerun leaves existing routines and the CEO untouched', async () => {
    const host = stubHost({
      existing: {
        agents: [
          {
            id: 'ceo-existing',
            role: 'ceo',
            status: 'idle',
            companyId: 'existing',
            adapterType: 'codex_local',
            adapterConfig: {},
            metadata: { templateRole: 'ceo' },
          },
        ],
        routines: [
          {
            id: 'routine-live',
            title: 'Release readiness check',
            status: 'active',
            assigneeAgentId: 'ceo-existing',
          },
        ],
      },
    });
    const { harness, dir } = await setup();
    try {
      const result: any = await harness.performAction('start-provision', {
        companyName: 'Existing',
        existingCompanyId: 'existing',
        presetName: 'studio',
        selectedModules: [],
        selectedRoles: [],
        ceoAdapter: { type: 'codex_local', model: '', cwd: '' },
      });
      expect(result.error).toBeUndefined();
      expect(host.routines.get('routine-live')).toMatchObject({
        status: 'active',
        assigneeAgentId: 'ceo-existing',
      });
      expect(
        host.calls.filter((c) => /\/api\/routines\//.test(c.path) && c.method === 'PATCH'),
      ).toEqual([]);
      const agentPatches = host.calls.filter(
        (c) => /\/api\/agents\/ceo-existing$/.test(c.path) && c.method === 'PATCH',
      );
      for (const patch of agentPatches) expect(patch.body).not.toHaveProperty('runtimeConfig');
      expect(wakes(host.calls)).toEqual([]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
