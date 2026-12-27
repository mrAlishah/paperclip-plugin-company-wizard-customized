import { useEffect, useRef, useState } from 'react';
import { useWizardDispatch } from '../../context/WizardContext';
import { useWizardAction as usePluginAction } from '../../use-wizard-action';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { ArrowLeft, Loader2, Rocket } from 'lucide-react';

type Workflow = 'new_idea' | 'existing_repo' | 'existing_source';
type Depth = 'lean' | 'standard' | 'comprehensive';
type Scope = 'discovery' | 'prototype' | 'build';

interface Company {
  id: string;
  name: string;
}
interface Project {
  id: string;
  name: string;
}
interface Receipt {
  requestIssueId?: string;
  identifier?: string;
  warnings?: string[];
}

const SELECT_CLASS = 'w-full min-h-11 rounded-md border border-input bg-background px-3';

const newKey = () => `req-${crypto.randomUUID()}`;

export function StepStudioRequest() {
  const dispatch = useWizardDispatch();
  const listCompanies = usePluginAction('list-companies');
  const listContext = usePluginAction('list-studio-context');
  const createRequest = usePluginAction('studio-create-request');
  const releaseDelivery = usePluginAction('studio-release-delivery');

  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [companyId, setCompanyId] = useState('');
  const [context, setContext] = useState<{ isStudio: boolean; projects: Project[] } | null>(null);
  const [title, setTitle] = useState('');
  const [brief, setBrief] = useState('');
  const [workflow, setWorkflow] = useState<Workflow>('new_idea');
  const [depth, setDepth] = useState<Depth>('standard');
  const [deliveryScope, setDeliveryScope] = useState<Scope>('build');
  const [gate1Applies, setGate1Applies] = useState(true);
  const [projectId, setProjectId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [requestIdentifier, setRequestIdentifier] = useState('');
  const [releaseMessage, setReleaseMessage] = useState<string | null>(null);
  const [releasing, setReleasing] = useState(false);
  const submittingRef = useRef(false);
  // A retry of the same selections reuses the key so the host resumes the same tree.
  const attempt = useRef<{ key: string; snapshot: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    listCompanies({})
      .then((r: any) => {
        if (cancelled) return;
        if (r?.error) setError(String(r.error));
        else setCompanies(Array.isArray(r?.companies) ? r.companies : []);
      })
      .catch((e: any) => !cancelled && setError(e?.message || 'Could not load companies'));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setContext(null);
    setProjectId('');
    if (!companyId) return;
    let cancelled = false;
    listContext({ targetCompanyId: companyId })
      .then((r: any) => {
        if (cancelled) return;
        if (r?.error) setError(String(r.error));
        else setContext({ isStudio: r.isStudio === true, projects: r.projects ?? [] });
      })
      .catch((e: any) => !cancelled && setError(e?.message || 'Could not load the company'));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId]);

  const onWorkflow = (value: Workflow) => {
    setWorkflow(value);
    setGate1Applies(value === 'new_idea');
  };

  const needsProject = workflow !== 'new_idea';
  const prototypeWithoutGate1 = deliveryScope === 'prototype' && !gate1Applies;
  const ready =
    context?.isStudio === true &&
    title.trim().length > 0 &&
    (!needsProject || projectId !== '') &&
    !prototypeWithoutGate1;

  const submit = async () => {
    if (submittingRef.current || !ready) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    const fields = {
      targetCompanyId: companyId,
      title: title.trim(),
      brief: brief.trim(),
      workflow,
      depth,
      deliveryScope,
      gate1Applies,
      gate1Mode: 'human',
      gate2Mode: 'human',
      ...(needsProject ? { projectId } : {}),
    };
    const snapshot = JSON.stringify(fields);
    if (attempt.current?.snapshot !== snapshot) attempt.current = { key: newKey(), snapshot };
    try {
      const result = (await createRequest({
        ...fields,
        requestKey: attempt.current.key,
      })) as Receipt & { error?: string; createdIssueIds?: string[] };
      if (result?.error) {
        const created = result.createdIssueIds?.length
          ? ` (${result.createdIssueIds.length} issues were created; submitting the same request again resumes it)`
          : '';
        throw new Error(`${result.error}${created}`);
      }
      attempt.current = null;
      setReceipt(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The request could not be submitted');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const release = async () => {
    if (releasing || !companyId || !requestIdentifier.trim()) return;
    setReleasing(true);
    setReleaseMessage(null);
    try {
      const r = (await releaseDelivery({
        targetCompanyId: companyId,
        requestIdentifier: requestIdentifier.trim(),
      })) as { error?: string; alreadyReleased?: boolean; warnings?: string[] };
      setReleaseMessage(
        r?.error
          ? r.error
          : r?.alreadyReleased
            ? 'Delivery was already released.'
            : [
                'Delivery released. The Software Engineer starts first; the CEO continues when code review and QA are done.',
                ...(r?.warnings ?? []),
              ].join(' '),
      );
    } catch (e) {
      setReleaseMessage(e instanceof Error ? e.message : 'Delivery could not be released');
    } finally {
      setReleasing(false);
    }
  };

  const releasePanel = (
    <div className="space-y-2 rounded-lg border p-4">
      <p className="text-sm font-medium">Release delivery after Gate 2</p>
      <p className="text-xs text-muted-foreground">
        Approve Gate 2 in Paperclip, then enter the request identifier (for example STU-4). Delivery
        is created only once your approval is recorded.
      </p>
      <div className="flex gap-2">
        <Input
          className="min-h-11"
          placeholder="Request identifier"
          value={requestIdentifier}
          onChange={(e) => setRequestIdentifier(e.target.value)}
        />
        <Button
          variant="outline"
          disabled={releasing || !companyId || !requestIdentifier.trim()}
          onClick={() => void release()}
        >
          {releasing ? 'Releasing…' : 'Release delivery'}
        </Button>
      </div>
      {releaseMessage && (
        <p className="text-xs text-muted-foreground wrap-break-word" role="status">
          {releaseMessage}
        </p>
      )}
    </div>
  );

  if (receipt) {
    return (
      <div className="space-y-4" role="status">
        <h2 className="text-xl font-semibold tracking-tight">Request submitted</h2>
        <p className="text-sm text-muted-foreground">
          {receipt.identifier ? `${receipt.identifier} — ` : ''}Discovery has been released. The
          gates wait for your decision in Paperclip. Delivery does not exist until you approve Gate
          2.
        </p>
        {receipt.warnings?.map((w) => (
          <p key={w} className="text-xs text-amber-600 wrap-break-word">
            {w}
          </p>
        ))}
        {releasePanel}
        <Button variant="outline" onClick={() => dispatch({ type: 'GO_TO', step: 'onboarding' })}>
          Done
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h2 className="text-xl font-semibold tracking-tight">Submit a Studio request</h2>
        <p className="text-sm text-muted-foreground">
          The request becomes a gated issue tree. Nothing is assigned or started until the whole
          tree, its blockers and the approval gates have been verified.
        </p>
      </div>

      <label className="block space-y-2 text-sm font-medium">
        <span>Company</span>
        <select
          className={SELECT_CLASS}
          value={companyId}
          disabled={!companies || submitting}
          onChange={(e) => setCompanyId(e.target.value)}
        >
          <option value="">{companies ? 'Select a company' : 'Loading…'}</option>
          {(companies ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      {context && !context.isStudio && (
        <p className="text-sm text-amber-700 dark:text-amber-300" role="alert">
          This company was not provisioned from the Studio preset.
        </p>
      )}

      <label className="block space-y-2 text-sm font-medium">
        <span>Title</span>
        <Input
          className="min-h-11"
          value={title}
          maxLength={200}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className="block space-y-2 text-sm font-medium">
        <span>Brief</span>
        <textarea
          className="w-full min-h-28 rounded-md border border-input bg-background p-3"
          value={brief}
          maxLength={8000}
          onChange={(e) => setBrief(e.target.value)}
        />
      </label>

      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block space-y-2 text-sm font-medium">
          <span>Workflow</span>
          <select
            className={SELECT_CLASS}
            value={workflow}
            onChange={(e) => onWorkflow(e.target.value as Workflow)}
          >
            <option value="new_idea">New product idea</option>
            <option value="existing_repo">Existing repository</option>
            <option value="existing_source">Existing source code</option>
          </select>
        </label>
        <label className="block space-y-2 text-sm font-medium">
          <span>Depth</span>
          <select
            className={SELECT_CLASS}
            value={depth}
            onChange={(e) => setDepth(e.target.value as Depth)}
          >
            <option value="lean">Lean</option>
            <option value="standard">Standard</option>
            <option value="comprehensive">Comprehensive</option>
          </select>
        </label>
        <label className="block space-y-2 text-sm font-medium">
          <span>Scope</span>
          <select
            className={SELECT_CLASS}
            value={deliveryScope}
            onChange={(e) => setDeliveryScope(e.target.value as Scope)}
          >
            <option value="discovery">Discovery only</option>
            <option value="prototype">Through prototype</option>
            <option value="build">Build</option>
          </select>
        </label>
      </div>

      {needsProject && (
        <label className="block space-y-2 text-sm font-medium">
          <span>Project</span>
          <select
            className={SELECT_CLASS}
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
          >
            <option value="">Select the project to work in</option>
            {(context?.projects ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={gate1Applies}
          onChange={(e) => setGate1Applies(e.target.checked)}
        />
        Gate 1 — operator approves product direction before prototyping
      </label>
      {prototypeWithoutGate1 && (
        <p className="text-sm text-amber-700 dark:text-amber-300" role="alert">
          A prototype-only request needs Gate 1. Enable it or choose another scope.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Gates are decided by you (human). Delegated and automatic gates are unavailable until an
        operator-approved authority matrix exists.
      </p>

      {error && (
        <p className="text-sm text-red-600 wrap-break-word" role="alert">
          {error}
        </p>
      )}

      {releasePanel}

      <div className="flex items-center justify-between">
        <Button
          variant="outline"
          disabled={submitting}
          onClick={() => dispatch({ type: 'GO_TO', step: 'onboarding' })}
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </Button>
        <Button disabled={!ready || submitting} onClick={() => void submit()}>
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Rocket className="h-4 w-4" />
          )}
          {submitting ? 'Submitting…' : 'Submit request'}
        </Button>
      </div>
    </div>
  );
}
