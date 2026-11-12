import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createTestHarness } from '@paperclipai/plugin-sdk/testing';
import manifest from '../src/manifest.js';
import plugin from '../src/worker.js';
import { studioGovernanceParams } from '../src/ui/components/StudioGovernance';

afterEach(() => {
  vi.unstubAllGlobals();
});

async function previewStudio(extra: Record<string, unknown>) {
  const tmp = await mkdtemp(join(tmpdir(), 'studio-governance-'));
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(JSON.stringify({ enableIsolatedWorkspaces: false }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    ),
  );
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
    const result = (await harness.performAction('preview-files', {
      companyName: 'Studio',
      presetName: 'studio',
      ...extra,
    })) as { files?: Record<string, string>; error?: string };
    expect(result.error).toBeUndefined();
    const files = result.files ?? {};
    const find = (suffix: string) =>
      Object.entries(files).find(([path]) => path.endsWith(suffix))?.[1] ?? '';
    return { gates: find('docs/studio-gates.md'), matrix: find('docs/authority-matrix.md') };
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

describe('Studio governance through the worker', () => {
  it('defaults both gates to human with a draft authority matrix', async () => {
    const { gates, matrix } = await previewStudio({});
    expect(gates).toMatch(/Gate 1 — Product direction .*\| `human` \|/);
    expect(gates).toMatch(/Gate 2 — Build authorization .*\| `human` \|/);
    expect(matrix).toContain('| Status | draft — not approved |');
  });

  it('fails closed when the UI requests delegated/auto without a confirmed approval', async () => {
    const { gates } = await previewStudio({
      studioGates: { gate1: 'delegated', gate2: 'auto' },
      studioAuthority: { version: 'v1', approvedBy: 'Op', approvedAt: '2026-01-01', confirmed: false },
    });
    expect(gates).toMatch(/Gate 1 — Product direction .*\| `human` \|/);
    expect(gates).toMatch(/Gate 2 — Build authorization .*\| `human` \|/);
  });

  it('applies each requested gate independently once the operator approves the matrix', async () => {
    const { gates, matrix } = await previewStudio({
      studioGates: { gate1: 'human', gate2: 'auto' },
      studioAuthority: { version: 'v2', approvedBy: 'Op', approvedAt: '2026-01-01', confirmed: true },
    });
    expect(gates).toMatch(/Gate 1 — Product direction .*\| `human` \|/);
    expect(gates).toMatch(/Gate 2 — Build authorization .*\| `auto` \|/);
    expect(matrix).toContain('| Status | approved |');
    expect(matrix).toContain('| Version | v2 |');
  });
});

describe('Studio governance UI wiring', () => {
  const base = {
    studioGates: { gate1: 'human', gate2: 'human' },
    studioAuthority: { version: 'v1', approvedBy: 'Op', approvedAt: '2026-01-01', confirmed: true },
  } as any;

  it('sends authority only when a gate is not human', () => {
    expect(studioGovernanceParams(base)).toEqual({
      studioGates: base.studioGates,
      studioAuthority: undefined,
    });
    const delegated = { ...base, studioGates: { gate1: 'delegated', gate2: 'human' } };
    expect(studioGovernanceParams(delegated).studioAuthority).toEqual(base.studioAuthority);
  });

  it('renders the selectors in the shared review and sends them to preview and provisioning', async () => {
    const review = await readFile('src/ui/components/ConfigReview.tsx', 'utf-8');
    const provision = await readFile('src/ui/components/steps/StepProvision.tsx', 'utf-8');
    const context = await readFile('src/ui/context/WizardContext.tsx', 'utf-8');
    expect(review).toContain('<StudioGovernance />');
    expect(review).toContain('...studioGovernanceParams(state)');
    expect(provision).toContain('...studioGovernanceParams(state)');
    expect(context).toContain("studioGates: { gate1: 'human', gate2: 'human' }");
  });
});
