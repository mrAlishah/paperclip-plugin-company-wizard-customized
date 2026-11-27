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

const agents = [
  { id: 'ceo-1', role: 'ceo', status: 'idle', metadata: { templateRole: 'ceo' } },
  { id: 'cr-1', role: 'engineer', status: 'idle', metadata: { templateRole: 'code-reviewer' } },
];
const stateKey = (companyId: string) => ({
  scopeKind: 'company' as const,
  scopeId: companyId,
  namespace: 'company-wizard',
  stateKey: 'wizard-manifest',
});
const wizardManifest = (preset: string | null) => ({
  pluginVersion: '0.9.0',
  preset,
  modules: [],
  roles: [],
  generatedFilePaths: {},
  routineTitles: [],
  updatedAt: '2026-11-27T00:00:00.000Z',
});
const request = {
  targetCompanyId: 'co',
  title: 'Habit tracker',
  brief: 'A tiny tracker',
  workflow: 'new_idea',
  depth: 'lean',
  requestKey: 'req-action-0001',
};

function stubHost() {
  const issues = new Map<string, any>();
  const docs = new Map<string, any>();
  const patches: any[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: any, init: any) => {
      const url = new URL(String(input), 'http://host.test');
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      const path = url.pathname;
      if (path === '/api/companies' && method === 'GET') return json([]);
      if (path === '/api/companies/co/agents') return json(agents);
      if (path === '/api/companies/co/issues' && method === 'GET') {
        const q = url.searchParams.get('q') ?? '';
        return json([...issues.values()].filter((i) => i.description?.includes(q)));
      }
      if (path === '/api/companies/co/issues' && method === 'POST') {
        const id = `issue-${issues.size + 1}`;
        issues.set(id, {
          id,
          companyId: 'co',
          identifier: `PAP-${issues.size + 1}`,
          ...body,
          parentId: body.parentId ?? null,
          blockedByIssueIds: body.blockedByIssueIds ?? [],
          assigneeAgentId: body.assigneeAgentId ?? null,
        });
        return json({ id }, 201);
      }
      const issueMatch = path.match(/^\/api\/issues\/([^/]+)$/);
      if (issueMatch && method === 'GET') return json(issues.get(issueMatch[1]));
      if (issueMatch && method === 'PATCH') {
        patches.push({ id: issueMatch[1], ...body });
        Object.assign(issues.get(issueMatch[1]), body);
        return json(issues.get(issueMatch[1]));
      }
      const docMatch = path.match(/^\/api\/issues\/([^/]+)\/documents\/([^/]+)$/);
      if (docMatch && method === 'GET') {
        const doc = docs.get(`${docMatch[1]}:${docMatch[2]}`);
        return doc ? json(doc) : json({ error: 'not found' }, 404);
      }
      if (docMatch && method === 'PUT') {
        docs.set(`${docMatch[1]}:${docMatch[2]}`, { ...body, latestRevisionId: 'r1' });
        return json({ ok: true });
      }
      return json({ error: `unexpected ${method} ${path}` }, 500);
    }),
  );
  return { issues, patches };
}

async function setup(preset: string | null) {
  const dir = await mkdtemp(join(tmpdir(), 'studio-request-'));
  const harness = createTestHarness({
    manifest,
    capabilities: manifest.capabilities,
    config: { companiesDir: dir, paperclipUrl: `http://studio-${Math.random()}.test` },
  });
  await plugin.definition.setup(harness.ctx);
  if (preset) await harness.ctx.state.set(stateKey('co'), wizardManifest(preset));
  return { harness, dir };
}

describe('studio-create-request action', () => {
  it('rejects companies that were not provisioned from the studio preset', async () => {
    const host = stubHost();
    const { harness, dir } = await setup('fast');
    try {
      const result: any = await harness.performAction('studio-create-request', request);
      expect(result.error).toMatch(/not provisioned from the Studio preset/);
      expect(host.issues.size).toBe(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('creates and releases a request tree in a studio company, exactly once', async () => {
    const host = stubHost();
    const { harness, dir } = await setup('studio');
    try {
      const result: any = await harness.performAction('studio-create-request', request);
      expect(result.error).toBeUndefined();
      expect(result.released).toBe(true);
      expect(host.issues.size).toBe(6);
      const discoveryPatch = host.patches.at(-1);
      expect(host.issues.get(discoveryPatch.id).title).toBe('Discovery & definition');

      const patchesAfterFirst = host.patches.length;
      const again: any = await harness.performAction('studio-create-request', request);
      expect(again.error).toBeUndefined();
      expect(host.issues.size).toBe(6);
      expect(host.patches.length).toBe(patchesAfterFirst);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
