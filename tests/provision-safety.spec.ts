import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTestHarness } from '@paperclipai/plugin-sdk/testing';
import manifest from '../src/manifest';
import plugin, { hireApprovalPreflightError, writeIssueDocument } from '../src/worker';

afterEach(() => vi.unstubAllGlobals());
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

async function run(params: Record<string, unknown>, approval: boolean | undefined) {
  const writes: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: any, init: any) => {
      const url = new URL(String(input), 'http://host.test');
      const method = init?.method ?? 'GET';
      if (method !== 'GET') writes.push(`${method} ${url.pathname}`);
      if (url.pathname === '/api/companies' && method === 'GET') return json([]);
      if (url.pathname === '/api/companies' && method === 'POST')
        return json({ id: 'new-co', name: 'Safety' });
      if (/^\/api\/companies\/(new-co|existing)$/.test(url.pathname) && method === 'GET')
        return json({
          id: url.pathname.split('/').pop(),
          name: 'Safety',
          ...(approval === undefined ? {} : { requireBoardApprovalForNewAgents: approval }),
        });
      if (/\/(projects|skills|routines|plugins|agents)$/.test(url.pathname) && method === 'GET')
        return json([]);
      if (url.pathname.endsWith('/settings/experimental'))
        return json({ enableIsolatedWorkspaces: false });
      return json({ id: 'x', agent: { id: 'a', status: 'idle' } });
    }),
  );
  const dir = await mkdtemp(join(tmpdir(), 'provision-safety-'));
  const harness = createTestHarness({
    manifest,
    capabilities: manifest.capabilities,
    config: { companiesDir: dir, paperclipUrl: `http://safety-${Math.random()}.test` },
  });
  await plugin.definition.setup(harness.ctx);
  try {
    const result: any = await harness.performAction('start-provision', {
      companyName: 'Safety',
      selectedModules: [],
      selectedRoles: [],
      ceoAdapter: { type: 'codex_local' },
      ...params,
    });
    return { result, writes };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe('hire-approval preflight for idle presets', () => {
  it('refuses an existing company without board approval before changing anything', async () => {
    const { result, writes } = await run(
      { presetName: 'studio', existingCompanyId: 'existing' },
      false,
    );
    expect(result.error).toMatch(/without board approval/);
    expect(result.error).toMatch(/Nothing was changed/);
    expect(writes).toEqual([]);
  });

  it('keeps a new company that lacks approval, unpopulated, with update guidance', async () => {
    const { result, writes } = await run({ presetName: 'studio' }, false);
    expect(result.error).toMatch(/was created but not populated/);
    expect(result.error).toMatch(/Update existing company/);
    expect(writes).toContain('POST /api/companies');
    expect(writes.some((w) => w.includes('agent-hires') || w.startsWith('DELETE'))).toBe(false);
  });

  it('fails closed when the setting is absent from the host response', async () => {
    const { result } = await run(
      { presetName: 'studio', existingCompanyId: 'existing' },
      undefined,
    );
    expect(result.error).toMatch(/without board approval/);
  });

  it('does not apply to presets that are not idle', async () => {
    const { result } = await run({ presetName: 'fast', existingCompanyId: 'existing' }, false);
    expect(result.error ?? '').not.toMatch(/without board approval/);
  });

  it('accepts a company that requires approval', () => {
    expect(hireApprovalPreflightError({ requireBoardApprovalForNewAgents: true })).toBeNull();
  });
});

describe('writeIssueDocument on hosts that require baseRevisionId', () => {
  const doc = { title: 'T', format: 'markdown', body: 'new body' };
  const conflict = Object.assign(new Error('409'), { status: 409 });
  const client = (opts: { exists?: any } = {}) => {
    const calls: any[] = [];
    return {
      calls,
      async putIssueDocument(_i: string, _k: string, d: any) {
        calls.push(d);
        if (d.baseRevisionId === null && opts.exists) throw conflict;
        return {};
      },
      async getIssueDocument() {
        return opts.exists;
      },
    };
  };

  it('creates an absent document', async () => {
    const c = client();
    expect(await writeIssueDocument(c, 'i', 'k', doc)).toBe(true);
    expect(c.calls).toHaveLength(1);
  });

  it('leaves an existing agent-maintained document untouched', async () => {
    const c = client({ exists: { body: 'agent text', title: 'T', latestRevisionId: 'r1' } });
    expect(await writeIssueDocument(c, 'i', 'k', doc, { keepExisting: true })).toBe(false);
    expect(c.calls).toHaveLength(1);
  });

  it('updates an existing document against its current revision', async () => {
    const c = client({ exists: { body: 'old', title: 'T', latestRevisionId: 'r7' } });
    expect(await writeIssueDocument(c, 'i', 'k', doc)).toBe(true);
    expect(c.calls.at(-1).baseRevisionId).toBe('r7');
  });

  it('skips an identical document and rethrows other errors', async () => {
    const c = client({ exists: { body: 'new body', title: 'T', latestRevisionId: 'r1' } });
    expect(await writeIssueDocument(c, 'i', 'k', doc)).toBe(false);
    const broken = {
      putIssueDocument: async () => {
        throw Object.assign(new Error('boom'), { status: 500 });
      },
      getIssueDocument: async () => null,
    };
    await expect(writeIssueDocument(broken, 'i', 'k', doc)).rejects.toThrow('boom');
  });
});
