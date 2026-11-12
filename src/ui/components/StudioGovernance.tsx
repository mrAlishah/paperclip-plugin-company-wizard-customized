import { useEffect, useRef, useState } from 'react';
import {
  getActiveModules,
  STUDIO_GATE_MODES,
  useWizard,
  useWizardDispatch,
  type StudioAuthorityInput,
  type StudioGateMode,
} from '../context/WizardContext';
import { resolveEffectiveGates } from '../../logic/studio-gates.js';
import { Input } from './ui/input';
import { useWizardAction } from '../use-wizard-action';

interface StudioPreflight {
  error?: string;
  hireApprovalError?: string | null;
  pendingAgentsError?: string | null;
  restore?: {
    gates: { gate1: StudioGateMode; gate2: StudioGateMode };
    authority: StudioAuthorityInput | null;
    files: Record<string, string>;
    warnings: string[];
  } | null;
}

const GATES = [
  ['gate1', 'Gate 1 — Product direction', 'Before UI/UX prototyping'],
  ['gate2', 'Gate 2 — Build authorization', 'Before any production coding'],
] as const;

const MODE_HELP: Record<StudioGateMode, string> = {
  human: 'The operator decides (default).',
  delegated: 'The CEO decides inside the approved authority matrix.',
  auto: 'Passes when exit criteria are met, inside the approved authority matrix.',
};

/** Gate 1 / Gate 2 selectors and authority approval, shown only for studio-workflows. */
export function StudioGovernance() {
  const state = useWizard();
  const dispatch = useWizardDispatch();
  const studioPreflight = useWizardAction('studio-preflight');
  const [preflight, setPreflight] = useState<StudioPreflight | null>(null);
  const checkedCompany = useRef('');
  const isStudio = getActiveModules(state).some((m) => m.name === 'studio-workflows');
  const companyId = state.existingCompanyId.trim();

  useEffect(() => {
    if (!isStudio || !companyId || checkedCompany.current === companyId) return;
    checkedCompany.current = companyId;
    setPreflight(null);
    studioPreflight({ existingCompanyId: companyId })
      .then((result: any) => {
        setPreflight(result ?? {});
        const restore = result?.restore;
        if (!restore) return;
        // Saved state was checksum- and approval-validated by the worker; operator edits made here win.
        dispatch({ type: 'SET_STUDIO_GATES', gates: restore.gates });
        if (restore.authority)
          dispatch({ type: 'SET_STUDIO_AUTHORITY', authority: restore.authority });
        for (const [path, content] of Object.entries(restore.files as Record<string, string>)) {
          if (!(path in state.fileOverrides))
            dispatch({ type: 'SET_FILE_OVERRIDE', path, content });
        }
      })
      .catch((err: any) => setPreflight({ error: err?.message || String(err) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStudio, companyId]);

  if (!isStudio) return null;

  const gates = state.studioGates;
  const authority = state.studioAuthority;
  const needsAuthority = gates.gate1 !== 'human' || gates.gate2 !== 'human';
  const effective = resolveEffectiveGates(gates, needsAuthority ? authority : null);
  const setAuthority = (patch: Partial<StudioAuthorityInput>) =>
    dispatch({ type: 'SET_STUDIO_AUTHORITY', authority: patch });

  return (
    <section className="rounded-lg border p-4 space-y-4" aria-label="Studio decision gates">
      <div>
        <h3 className="text-sm font-medium">Studio decision gates</h3>
        <p className="text-sm text-muted-foreground">
          Each gate is set independently and defaults to human approval. Gates are followed through
          agent instructions and recorded in Paperclip; Paperclip itself does not block work based
          on gate state.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {GATES.map(([key, label, when]) => (
          <label key={key} className="block space-y-2 text-sm font-medium">
            <span>{label}</span>
            <select
              className="w-full min-h-11 rounded-md border border-input bg-background px-3"
              value={gates[key]}
              onChange={(e) =>
                dispatch({
                  type: 'SET_STUDIO_GATES',
                  gates: { [key]: e.target.value as StudioGateMode },
                })
              }
            >
              {STUDIO_GATE_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {mode}
                </option>
              ))}
            </select>
            <span className="block text-xs font-normal text-muted-foreground">
              {when}. {MODE_HELP[gates[key]]}
            </span>
          </label>
        ))}
      </div>
      {needsAuthority && (
        <div className="space-y-3 rounded-md border border-dashed p-3">
          <p className="text-sm">
            <code>delegated</code> and <code>auto</code> require your approval of the authority
            matrix (<code>docs/authority-matrix.md</code>: approvers, scope, budget boundaries,
            escalations, audit). Without a complete approval those gates are provisioned as{' '}
            <code>human</code>.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block space-y-1 text-sm font-medium">
              <span>Matrix version</span>
              <Input
                value={authority.version}
                placeholder="v1"
                onChange={(e) => setAuthority({ version: e.target.value })}
              />
            </label>
            <label className="block space-y-1 text-sm font-medium">
              <span>Approved by</span>
              <Input
                value={authority.approvedBy}
                placeholder="Operator name"
                onChange={(e) => setAuthority({ approvedBy: e.target.value })}
              />
            </label>
            <label className="block space-y-1 text-sm font-medium">
              <span>Approved on</span>
              <Input
                type="date"
                value={authority.approvedAt}
                onChange={(e) => setAuthority({ approvedAt: e.target.value })}
              />
            </label>
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={authority.confirmed}
              onChange={(e) => setAuthority({ confirmed: e.target.checked })}
            />
            I am the operator and approve this authority matrix version, including its scope, budget
            boundaries and escalation rules. Review and edit it in the file preview first.
          </label>
        </div>
      )}
      <div className="space-y-1 text-sm" role="status" aria-label="Studio preflight">
        {!companyId ? (
          <p>
            Hire approval: the Wizard turns on <em>Require board approval for new agents</em> for
            the new company before any hire, so Paperclip verifies (and model-probes) no agent until
            you approve it.
          </p>
        ) : !preflight ? (
          <p className="text-muted-foreground">Checking the company's hire approval setting…</p>
        ) : preflight.error ? (
          <p className="text-destructive">Studio preflight failed: {preflight.error}</p>
        ) : preflight.hireApprovalError ? (
          <p className="text-destructive">
            Provisioning will be refused. {preflight.hireApprovalError}
          </p>
        ) : (
          <p>Hire approval: new agents in this company require board approval.</p>
        )}
        {preflight?.pendingAgentsError && (
          <p className="text-destructive">
            Provisioning will be refused. {preflight.pendingAgentsError}
          </p>
        )}
        {companyId && preflight?.hireApprovalError === null && (
          <p className="text-muted-foreground">
            Re-provisioning changes existing agents' instructions; Paperclip may re-verify those
            agents, which runs a short model probe on instances with model credentials.
          </p>
        )}
        {preflight?.restore && (
          <p>
            Restored the company's saved Studio state: {Object.keys(preflight.restore.files).length}{' '}
            documents (checksums verified), gates {preflight.restore.gates.gate1}/
            {preflight.restore.gates.gate2}
            {preflight.restore.authority
              ? `, authority matrix ${preflight.restore.authority.version} approved by ${preflight.restore.authority.approvedBy} on ${preflight.restore.authority.approvedAt}`
              : ''}
            .
          </p>
        )}
        {preflight?.restore?.warnings.map((warning) => (
          <p key={warning} className="text-amber-700 dark:text-amber-300">
            {warning}
          </p>
        ))}
      </div>
      <p className="text-sm" role="status">
        Effective: Gate 1 <strong>{effective.gate1}</strong>, Gate 2{' '}
        <strong>{effective.gate2}</strong>
        {effective.authority ? ` · authority matrix ${effective.authority.version} approved` : ''}
      </p>
      {effective.warnings.map((warning) => (
        <p key={warning} className="text-sm text-amber-700 dark:text-amber-300">
          {warning}
        </p>
      ))}
    </section>
  );
}

/** Params sent to preview-files / start-provision; authority only when it can matter. */
export function studioGovernanceParams(state: ReturnType<typeof useWizard>) {
  const needsAuthority = state.studioGates.gate1 !== 'human' || state.studioGates.gate2 !== 'human';
  return {
    studioGates: state.studioGates,
    studioAuthority: needsAuthority ? state.studioAuthority : undefined,
  };
}

/** Changes exactly when the generated gate/authority text would change. */
export function studioPreviewFingerprint(state: ReturnType<typeof useWizard>) {
  const { studioGates, studioAuthority } = studioGovernanceParams(state);
  const effective = resolveEffectiveGates(studioGates, studioAuthority ?? null);
  return JSON.stringify([
    effective.gate1,
    effective.gate2,
    effective.requested,
    effective.authority,
  ]);
}
