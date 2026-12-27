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
  const files = new Map<string, any>();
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
      if (/\/skills\/[^/]+\/files$/.test(path)) {
        const key = `${path}:${body.path ?? url.searchParams.get('path')}`;
        if (method === 'GET')
          return json(files.get(key) ?? { error: 'not found' }, files.has(key) ? 200 : 404);
        files.set(key, body);
        return json(body);
      }
      if (path.endsWith('/skills') && method === 'POST')
        return json({ id: `skill-${body.slug}`, key: `c/${body.slug}`, slug: body.slug }, 201);
      return json({ id: `fixture-${++n}`, ...body });
    }),
  );
  return { calls };
}

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), 'studio-std-'));
  const harness = createTestHarness({
    manifest,
    capabilities: manifest.capabilities,
    config: { companiesDir: dir, paperclipUrl: `http://std-${Math.random()}.test` },
  });
  await plugin.definition.setup(harness.ctx);
  return { harness, dir };
}

const ROLES = [
  'product-owner',
  'market-researcher',
  'ux-researcher',
  'ui-designer',
  'cto',
  'engineer',
  'qa',
  'security-engineer',
  'code-reviewer',
  'devops',
  'technical-writer',
  'studio-navigator',
];
const CLAUDE: Record<string, string> = {
  ceo: 'claude-sonnet-5-6',
  cto: 'claude-sonnet-5-6',
  'code-reviewer': 'claude-sonnet-5-6',
  'technical-writer': 'claude-haiku-5-5',
};
const SLOW = ['engineer', 'qa', 'devops'];
const wizardDefault = { type: 'codex_local', model: '', cwd: '', updateExistingAgents: false };

async function hire(extra: any = {}, agents: any[] = []) {
  const host = stubHost(agents);
  const { harness, dir } = await setup();
  try {
    const result: any = await harness.performAction('start-provision', {
      companyName: 'Studio',
      presetName: 'studio',
      selectedModules: [],
      selectedRoles: ROLES,
      ceoAdapter: wizardDefault,
      ...extra,
    });
    expect(result.error).toBeUndefined();
    const bodies = new Map<string, any>();
    for (const c of host.calls)
      if (c.path.endsWith('/agent-hires')) bodies.set(c.body.metadata.templateRole, c.body);
    return { bodies, calls: host.calls };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe('Studio standard agent settings', () => {
  it('hires all 13 agents with the standard adapter, model, timeout, permissions and connection', async () => {
    const { bodies } = await hire();
    expect([...bodies.keys()].sort()).toEqual(['ceo', ...ROLES].sort());
    for (const [role, body] of bodies) {
      const claude = role in CLAUDE;
      expect(body.adapterType, role).toBe(claude ? 'claude_local' : 'codex_local');
      expect(body.adapterConfig.model, role).toBe(CLAUDE[role]);
      expect(body.adapterConfig.timeoutSec, role).toBe(SLOW.includes(role) ? 900 : 600);
      expect(body.permissions, role).toEqual({ canCreateAgents: false, canCreateSkills: false });
      expect(body.runtimeConfig, role).toMatchObject({
        heartbeat: { enabled: false },
        aiConnection: {
          provider: claude ? 'anthropic' : 'openai',
          method: 'subscription',
          mode: 'responsible_user',
        },
      });
      expect(body.adapterConfig.dangerouslySkipPermissions, role).toBeUndefined();
      expect(body.adapterConfig.dangerouslyBypassApprovalsAndSandbox, role).toBeUndefined();
    }
  });

  it('a team adapter or model chosen in the wizard replaces the preset adapter and model', async () => {
    const model = await hire({ ceoAdapter: { type: 'codex_local', model: 'my-model', cwd: '' } });
    for (const [role, body] of model.bodies) {
      expect(body.adapterType, role).toBe('codex_local');
      expect(body.adapterConfig.model, role).toBe('my-model');
      expect(body.runtimeConfig.aiConnection.provider, role).toBe('openai');
    }
    const other = await hire({ ceoAdapter: { type: 'gemini_local', model: '', cwd: '' } });
    for (const [role, body] of other.bodies) {
      expect(body.adapterType, role).toBe('gemini_local');
      expect(body.runtimeConfig, role).not.toHaveProperty('aiConnection');
      expect(body.adapterConfig.timeoutSec, role).toBe(SLOW.includes(role) ? 900 : 600);
    }
  });

  it('never changes the settings of an existing agent', async () => {
    const agent = (id: string, role: string, templateRole: string) => ({
      id,
      role,
      name: id,
      title: id,
      status: 'idle',
      companyId: 'existing',
      adapterType: 'codex_local',
      adapterConfig: { model: 'operator-model' },
      runtimeConfig: {},
      metadata: { templateRole },
    });
    const { bodies, calls } = await hire(
      { companyName: 'Existing', existingCompanyId: 'existing' },
      [agent('ceo-1', 'ceo', 'ceo'), agent('cto-1', 'cto', 'cto')],
    );
    expect(bodies.has('ceo')).toBe(false);
    expect(bodies.has('cto')).toBe(false);
    const patches = calls.filter(
      (c) => c.method === 'PATCH' && /^\/api\/agents\/(ceo|cto)-1$/.test(c.path),
    );
    expect(patches.length).toBeGreaterThan(0);
    for (const patch of patches)
      for (const key of ['adapterType', 'adapterConfig', 'runtimeConfig', 'permissions'])
        expect(patch.body).not.toHaveProperty(key);
  });

  it('leaves other presets on the team adapter, without standard settings', async () => {
    const { bodies } = await hire({
      presetName: 'fast',
      selectedRoles: ['engineer'],
    });
    for (const [role, body] of bodies) {
      expect(body.adapterType, role).toBe('codex_local');
      expect(body.adapterConfig.timeoutSec, role).toBeUndefined();
      expect(body.runtimeConfig, role).not.toHaveProperty('aiConnection');
    }
    expect(bodies.get('ceo').permissions).toEqual({ canCreateAgents: true });
    expect(bodies.get('engineer')).not.toHaveProperty('permissions');
  });
});
