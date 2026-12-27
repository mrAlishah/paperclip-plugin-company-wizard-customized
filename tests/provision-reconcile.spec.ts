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

async function provision(listCompanies: (read: number) => Response, healthyReads = 1) {
  const posts: string[] = [];
  let reads = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: any, init: any) => {
      const url = new URL(String(input), 'http://host.test');
      const method = init?.method ?? 'GET';
      if (url.pathname === '/api/companies' && method === 'GET') {
        // The client's connect probe also lists companies; only the reconcile read is controlled.
        reads += 1;
        return reads <= healthyReads ? json([]) : listCompanies(reads);
      }
      if (method === 'POST') posts.push(url.pathname);
      if (url.pathname === '/api/companies' && method === 'POST')
        return json({ id: 'new', name: 'Studio' });
      return json({ id: 'x' });
    }),
  );
  const dir = await mkdtemp(join(tmpdir(), 'provision-reconcile-'));
  const harness = createTestHarness({
    manifest,
    capabilities: manifest.capabilities,
    config: { companiesDir: dir, paperclipUrl: `http://reconcile-${Math.random()}.test` },
  });
  await plugin.definition.setup(harness.ctx);
  try {
    const result: any = await harness.performAction('start-provision', {
      companyName: 'Studio',
      presetName: 'studio',
      selectedModules: [],
      selectedRoles: [],
      ceoAdapter: { type: 'codex_local' },
    });
    return { result, posts, reads };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe('provisioning reconciles with native state before creating a company', () => {
  it('refuses to create a duplicate when a same-name company already exists', async () => {
    const { result, posts } = await provision(() => json([{ id: 'abc-123', name: ' studio ' }]));
    expect(result.error).toMatch(/already exists \(id abc-123\)/);
    expect(result.error).toMatch(/Update existing company/);
    expect(posts).not.toContain('/api/companies');
  });

  it('creates nothing when it cannot rule out a duplicate', async () => {
    // First pass counts the company reads of a normal run; the last one is the reconcile read.
    const normal = await provision(() => json([]), 0);
    const { result, posts } = await provision(() => json({ error: 'busy' }, 503), normal.reads - 1);
    expect(result.error).toMatch(/cannot be ruled out/);
    expect(posts).not.toContain('/api/companies');
  });

  it('creates the company when no same-name company exists', async () => {
    const { result, posts } = await provision(() => json([{ id: 'other', name: 'Another' }]));
    expect(posts).toContain('/api/companies');
    expect(result.error ?? '').not.toMatch(/already exists/);
  });
});
