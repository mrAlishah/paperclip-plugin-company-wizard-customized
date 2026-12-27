# Company Wizard Studio — Architecture

Status: **Revision 2 — implemented** · Date: 2026-11-27 · Implements: [STUDIO-PRODUCT-SPEC.md](STUDIO-PRODUCT-SPEC.md)

## 1. Ownership (Native-First)

| Concern | Owner | Studio responsibility |
|---|---|---|
| Connections, credentials, models, adapters, effort, cwd, runtime, lifecycle, verification, scheduling, wakes, recovery | Paperclip | Send only native creation fields for new hires; never patch reused agents |
| Issues, blockers, approvals, execution policies, audit | Paperclip | Create and read them with native fields; verify by read-back |
| Export/import | Paperclip | Produce an idle company to export; select Studio-authored skills |
| Organization design, roles, skills, process guidance, gate wiring, template version | Company Wizard | Template content plus small worker changes |
| Source, specs, tests | Git (project repository) | Skills direct durable documents to the project's `docs/` |

## 2. Native capabilities relied on (verified on `2026.1106.0`)

Source evidence from the local Core tag, then confirmed on a running instance (see the delivery report):

| Capability | Source | Host result |
|---|---|---|
| Issue `executionPolicy` approval stage; participants agent or user | `docs/guides/execution-policy.md` | Stored as submitted, including the `local-board` user; operator approval records `completed/approved` |
| Stage with no valid participant is dropped | same | Reason for the read-back check |
| `blockedByIssueIds`; blocked issues stay idle | `heartbeat-dependency-scheduling.test.ts` | Only the unblocked assignee ran |
| Routine `paused` with no assignee allowed; pending assignee rejected even if paused | `routine.ts`, `agent-assignability.ts` | Required routine created paused and unassigned in governed and ungoverned runs |
| Agent lifecycle `verifying` → `ready` | `agent-lifecycle/domain/policy.ts` | New agents start `paused`; assignable only when ready |
| Company export/import (`exports`, `imports`) | `company-portability.ts` | Faithful for roles, reporting, skills, routine + trigger; docs not exported |
| Agent cross-issue writes need a heartbeat run id | host response | Agents with a run id can edit blockers and policies |

Not used: native `workflows`/`cases` (feature-gated, would duplicate the workflow model), `decisions`, `board-chat`.

## 3. Components

```
templates/presets/studio/preset.meta.json       version 0.2.0, provisioning.idleByDefault
templates/roles/market-researcher/              new role
templates/modules/studio-workflow/              docs (workflow, authority matrix v1 draft), skill studio-request-triage (portable)
templates/modules/{market-analysis,competitive-intel}  market-researcher first owner; displaced owners become fallbacks
src/logic/provisioning-defaults.js              resolveProvisioningDefaults(preset) → posture
src/logic/ceo-defaults.js                       heartbeatEnabled, permissionBypass options
src/logic/assemble.js                           skipModuleIssues option
src/logic/studio-request.js                     pure plan builder
src/logic/studio-request-run.js                 runStudioRequest, releaseStudioDelivery (client-injected)
src/worker.ts                                   idle provisioning, handoff, actions
src/ui/components/steps/StepStudioRequest.tsx   request form, release panel
```

### 3.1 Idle provisioning

`resolveProvisioningDefaults` yields `{ idle, routineStatus, ceoHeartbeatEnabled, permissionBypass, skipModuleIssues }`. In an idle run the worker: creates routines paused and unassigned; defers governance-issue, bootstrap and watchdog assignment; creates the bootstrap issue unassigned with the `company-wizard-bootstrap` binding extended by `handoff: { issueIds, routines: [{id, title, agentId}] }`; leaves existing routines and reused agents untouched. `start-bootstrap` validates the binding, assigns the CEO, hands off governance issues and routine owners (best effort, warnings for owners still pending), restores the watchdog and triggers the CEO.

### 3.2 Request intake

`buildStudioRequestPlan` returns an ordered issue plan (parents and blockers first). `runStudioRequest`:

1. List agents; require an eligible CEO and derive eligible role agents (`metadata.templateRole`).
2. Build the plan (validation, restricted gate modes, project binding, Code Reviewer requirement for build).
3. Find existing issues of this `requestKey` by the description marker `<!-- studio-request:<key>:<issue> -->`.
4. Create missing issues **unassigned** with parent, blockers, project and policy.
5. Write and re-read the `studio-request` document (`approverUserId` recorded for release).
6. Read every issue back and verify company, parent, blockers and the operator approval stage.
7. Assign non-Discovery issues, then Discovery last; never override an existing assignee.

Any failure returns `{ error, createdIssueIds }` and starts nothing; resubmitting resumes.

Tree: `Request → Discovery → Gate 1 → Prototype → Gate 2`, with Gate 1 and Prototype only when Gate 1 applies and Gate 2 only for build scope.

### 3.3 Delivery release

`releaseStudioDelivery` resolves the request by identifier, reads the `studio-request` document, finds Gate 2 and requires: status `done`, `executionState.status = completed`, `lastDecisionOutcome = approved`, the sole approval participant equals the recorded operator, and the approval stage id is in `completedStageIds`. It then requires an eligible CEO, Software Engineer and Code Reviewer (and QA Engineer when provisioned), creates the tasks of `buildDeliveryPlan` unassigned, reads back parents, blockers and the single review stage, and assigns them with Implementation last. An assigned Implementation means the release finished; anything less is completed by the next call.

### 3.4 Actions

`studio-create-request`, `studio-release-delivery`, `list-studio-context` (all board-authorized, all return `{ error }`, never throw, all reject non-Studio targets).

## 4. Compatibility and limits

- Plugin 0.9.0 declares API version 1 and was exercised against the stock `2026.1106.0` package. The dedicated Personal Studio runs a `+2601`-commit fork build of the same base; not yet exercised there.
- Plugin action RPCs time out after 30 seconds; a loaded host can still finish provisioning server-side.
- UI behavior is typechecked and wiring-tested only; it has not been driven in a browser.

## 5. Risks

| Risk | Mitigation |
|---|---|
| Agents can edit blockers/policies and create unblocked work | Release-path verification; documented limit; restricted pilot |
| Imported company lacks docs | Process rules in the CEO skill; same-host docs links |
| Routine owners not carried by import | Imported routine is paused and unassigned; operator assigns |
| Fork divergence in `worker.ts` | Small named edits recorded in `myCHANGELOG.md` |
