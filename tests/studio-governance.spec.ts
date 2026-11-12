import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createTestHarness } from '@paperclipai/plugin-sdk/testing';
import manifest from '../src/manifest.js';
import plugin from '../src/worker.js';
import {
  studioGovernanceParams,
  studioPreviewFingerprint,
} from '../src/ui/components/StudioGovernance';
import { syncManagedBlocks } from '../src/logic/studio-gates.js';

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
    return {
      gates: find('docs/studio-gates.md'),
      matrix: find('docs/authority-matrix.md'),
      bootstrap: find('BOOTSTRAP.md'),
    };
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

describe('Studio preview never goes stale on gate changes', () => {
  const approved = { version: 'v1', approvedBy: 'Op', approvedAt: '2026-01-01', confirmed: true };
  const state = (gate1: string, gate2: string, authority: Record<string, unknown> = approved) =>
    ({ studioGates: { gate1, gate2 }, studioAuthority: authority }) as any;

  it('changes the preview fingerprint on every human/delegated/auto switch', () => {
    const modes = ['human', 'delegated', 'auto'];
    const prints = new Set<string>();
    for (const g1 of modes) for (const g2 of modes) prints.add(studioPreviewFingerprint(state(g1, g2)));
    expect(prints.size).toBe(9);
  });

  it('ignores invalid approval keystrokes but reloads once the approval becomes valid', () => {
    const draft = (patch: Record<string, unknown>) =>
      studioPreviewFingerprint(state('delegated', 'human', { ...approved, confirmed: false, ...patch }));
    expect(draft({ version: 'v' })).toBe(draft({ version: 'v1', approvedBy: 'O' }));
    const future = studioPreviewFingerprint(
      state('delegated', 'human', { ...approved, approvedAt: '2999-01-01' }),
    );
    expect(future).toBe(draft({}));
    expect(studioPreviewFingerprint(state('delegated', 'human'))).not.toBe(draft({}));
  });

  it('keeps an operator matrix edit while gate blocks follow human -> delegated -> auto -> human', async () => {
    const first = await previewStudio({});
    const edited = first.matrix.replace(
      '| Estimated agent spend per sprint | |',
      '| Estimated agent spend per sprint | 500 USD |',
    );
    expect(edited).not.toBe(first.matrix);
    let override = edited;
    const steps = [
      { gates: { gate1: 'delegated', gate2: 'human' }, authority: approved, status: 'approved' },
      { gates: { gate1: 'auto', gate2: 'auto' }, authority: approved, status: 'approved' },
      {
        gates: { gate1: 'auto', gate2: 'delegated' },
        authority: { ...approved, confirmed: false },
        status: 'draft — not approved',
      },
      { gates: { gate1: 'human', gate2: 'human' }, authority: undefined, status: 'draft — not approved' },
    ];
    for (const step of steps) {
      const next = await previewStudio({ studioGates: step.gates, studioAuthority: step.authority });
      override = syncManagedBlocks(override, next.matrix);
      expect(override, JSON.stringify(step.gates)).toContain(`| Status | ${step.status} |`);
      expect(override).toContain('| Estimated agent spend per sprint | 500 USD |');
      // Apart from the operator's own edit, the synced file equals the fresh preview.
      expect(override).toBe(
        next.matrix.replace(
          '| Estimated agent spend per sprint | |',
          '| Estimated agent spend per sprint | 500 USD |',
        ),
      );
      const bootstrapEdit = syncManagedBlocks(`${first.bootstrap}\nOperator line\n`, next.bootstrap);
      expect(bootstrapEdit).toContain(
        step.status === 'approved' ? 'Authority matrix: approved v1 by Op' : 'Authority matrix: draft',
      );
    }
  });
});
