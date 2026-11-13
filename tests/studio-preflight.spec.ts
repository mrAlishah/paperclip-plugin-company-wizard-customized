import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestHarness } from '@paperclipai/plugin-sdk/testing';
import manifest from '../src/manifest.js';
import plugin from '../src/worker.js';
import { resolveEffectiveGates } from '../src/logic/studio-gates.js';
import { buildStudioState, encodeStudioState } from '../src/logic/studio-state.js';

afterEach(() => vi.unstubAllGlobals());

const matrix = '# Authority\n\nStatus: approved v2\n';
const savedState = buildStudioState(
  resolveEffectiveGates(
    { gate1: 'delegated', gate2: 'auto' },
    { version: 'v2', approvedBy: 'Op', approvedAt: '2026-11-01', confirmed: true },
  ),
  { 'docs/authority-matrix.md': matrix, 'docs/studio-gates.md': '# Gates\n' },
  'source-co',
);

async function preflight(company: Record<string, unknown>, stateDoc: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      const path = new URL(String(input)).pathname;
      const json = (value: unknown, status = 200) =>
        new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
      if (path === '/api/companies/imp-1') return json({ id: 'imp-1', name: 'Imported', ...company });
      if (path === '/api/companies/imp-1/agents')
        return json([{ id: 'a-1', name: 'CEO', status: company.pendingCeo ? 'pending_approval' : 'paused' }]);
      if (path === '/api/companies/imp-1/issues')
        return json([{ id: 'bo-9', companyId: 'imp-1', title: 'Board Operations' }]);
      if (path === '/api/issues/bo-9/documents/company-wizard-studio')
        return stateDoc ? json(stateDoc) : json({ error: 'Not found' }, 404);
      return json({ ok: true });
    }),
  );
  const harness = createTestHarness({
    manifest,
    capabilities: manifest.capabilities,
    config: { paperclipUrl: 'http://paperclip.test' },
  });
  await plugin.definition.setup(harness.ctx);
  return (await harness.performAction('studio-preflight', { existingCompanyId: 'imp-1' })) as any;
}

describe('studio-preflight', () => {
  it('restores an imported company with human gates and the source approval as evidence only', async () => {
    const result = await preflight(
      { requireBoardApprovalForNewAgents: true },
      { companyId: 'imp-1', issueId: 'bo-9', body: encodeStudioState(savedState) },
    );
    expect(result.error).toBeUndefined();
    expect(result.hireApprovalError).toBeNull();
    expect(result.pendingAgentsError).toBeNull();
    expect(result.restore.gates).toEqual({ gate1: 'human', gate2: 'human' });
    expect(result.restore.authority).toBeNull();
    expect(result.restore.historicalAuthority).toMatchObject({ version: 'v2', approvedBy: 'Op', companyId: 'source-co' });
    expect(result.restore.files['docs/authority-matrix.md']).toBe(matrix);
    expect(result.restore.warnings.join('\n')).toMatch(/not this one/);
  });

  it("keeps a company's own recorded approval on a re-run", async () => {
    const own = buildStudioState(
      resolveEffectiveGates(
        { gate1: 'delegated', gate2: 'auto' },
        { version: 'v2', approvedBy: 'Op', approvedAt: '2026-11-01', confirmed: true },
      ),
      { 'docs/authority-matrix.md': matrix },
      'imp-1',
    );
    const result = await preflight(
      { requireBoardApprovalForNewAgents: true },
      { companyId: 'imp-1', issueId: 'bo-9', body: encodeStudioState(own) },
    );
    expect(result.restore.gates).toEqual({ gate1: 'delegated', gate2: 'auto' });
    expect(result.restore.authority).toMatchObject({ version: 'v2', confirmed: true });
  });

  it('reports a company without hire approval and ignores state from another company', async () => {
    const result = await preflight(
      { pendingCeo: true },
      { companyId: 'other', issueId: 'bo-9', body: encodeStudioState(savedState) },
    );
    expect(result.hireApprovalError).toMatch(/Require board approval for new agents/);
    expect(result.pendingAgentsError).toMatch(/await hire approval \(CEO\)/);
    expect(result.restore).toBeNull();
  });
});
