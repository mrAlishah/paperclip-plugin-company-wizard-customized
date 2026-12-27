import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// No DOM runtime is installed, so these pin the wiring contracts only. Behavior in a
// real browser is verified separately on the isolated host.
const read = (p: string) => readFileSync(p, 'utf8');

describe('studio request UI wiring', () => {
  it('registers the step, its path and history restore', () => {
    const shell = read('src/ui/components/WizardShell.tsx');
    expect(shell).toContain("'studio-request': StepStudioRequest");
    expect(shell).toContain("value === 'studio'");
    const context = read('src/ui/context/WizardContext.tsx');
    expect(context).toContain("'manual' | 'ai' | 'update' | 'studio'");
    expect(context).toContain("step = 'studio-request'");
  });

  it('is reachable from onboarding and uses the authenticated board action path', () => {
    expect(read('src/ui/components/steps/StepOnboarding.tsx')).toContain(
      "dispatch({ type: 'SET_PATH', path: 'studio' })",
    );
    const actions = read('src/ui/use-wizard-action.ts');
    expect(actions).toContain("'studio-create-request'");
    expect(actions).toContain("'list-studio-context'");
    expect(actions).toContain("'studio-release-delivery'");
  });

  it('only offers human gates, guards double submit and reuses the key for the same selections', () => {
    const step = read('src/ui/components/steps/StepStudioRequest.tsx');
    expect(step).toContain("gate1Mode: 'human'");
    expect(step).toContain("gate2Mode: 'human'");
    expect(step).toContain('submittingRef.current');
    expect(step).toContain('attempt.current?.snapshot !== snapshot');
    expect(step).not.toMatch(/gate[12]Mode:\s*['"](delegated|auto)/);
  });
});
