# Company Wizard Studio — Product Specification

Status: **Revision 2 — implemented** (post independent review) · Date: 2026-11-27 · Scope: `personal/projects/paperclip_ai`
Companions: [STUDIO-ARCHITECTURE.md](STUDIO-ARCHITECTURE.md) · [STUDIO-IMPLEMENTATION-PLAN.md](STUDIO-IMPLEMENTATION-PLAN.md) · [STUDIO-PLAN-REVIEW.md](STUDIO-PLAN-REVIEW.md) · [STUDIO-R1-DELIVERY-REPORT.md](STUDIO-R1-DELIVERY-REPORT.md)

Built on the clean Company Wizard baseline (`main` at `c65dd59`, plugin 0.8.4). No earlier Studio implementation is inherited.

## 1. Problem

A new Paperclip company is a blank slate, and stock Wizard provisioning is not idle: it assigns issues, enables a CEO timer, creates active routines and adds permission-bypass flags. The Studio needs an organization that does nothing until the operator submits a request, then runs a gated, adaptive product-engineering process whose gates are real wherever Paperclip can enforce them, and honestly labeled where it cannot.

## 2. Product (Release 1)

1. **Studio Master Template** — the `studio` preset (template version 0.2.0): 12 roles (the new `market-researcher` plus existing roles), 13 modules (existing plus `studio-workflow`), no routine active.
2. **Idle-by-default provisioning** (preset flag `provisioning.idleByDefault`).
3. **Studio request intake** — a wizard entry and worker actions that create a verified, gated native issue tree and release Delivery only after the operator's recorded Gate 2 approval.
4. **Native-setting preservation** — re-provisioning never patches adapter, model, effort or runtime of reused agents.

Everything else is Paperclip-native: connections, models, adapters, lifecycle, scheduling, approvals, execution policies, blockers, watchdogs, export/import.

## 3. Workflows

| ID | Workflow | Gate 1 default | Phases |
|---|---|---|---|
| A | New idea → validated MVP | applies | Discovery → Gate 1 → Prototype → Gate 2 → Delivery |
| B | Existing repository → features, fixes, refactors, QA | not applicable | Discovery → [Gate 1] → Gate 2 → Delivery |
| C | Existing source → assess, stabilize, modernize | not applicable | Discovery → [Gate 1] → Gate 2 → Delivery |

Delivery scope: `discovery` (Request + Discovery), `prototype` (adds Gate 1 and Prototype; requires Gate 1), `build` (default; adds Gate 2, then Delivery after release). Depth: `lean` | `standard` | `comprehensive`. B and C require a project binding. Gate decision modes are **human** only in R1.

## 4. Requirements

- **FR-1 Inventory.** CEO, CTO, Product Owner, Market Researcher, UX Researcher, UI Designer, Engineer, QA, Security Engineer, Code Reviewer, DevOps, Technical Writer; modules vision-workshop, market-analysis, competitive-intel, user-testing, tech-stack, architecture-plan, codebase-onboarding, github-repo, pr-review, security-audit, documentation, release-management, studio-workflow.
- **FR-2 Research ownership.** `market-researcher` is primary for market analysis and competitive intelligence when present; UX Researcher and Customer Success keep fallback skills. Absent roles degrade to existing fallback owners.
- **FR-3 Idle.** For an idle preset: routines are created `paused` and unassigned (owners recorded for handoff); the CEO heartbeat is disabled; no issue is assigned; no watchdog is attached; module-level issues are not queued; no permission-bypass flags are added; hires stay governed and are never auto-approved. `start-bootstrap` assigns the bootstrap issue, governance issues and routine owners (routines stay paused). Existing routines in a reused company are untouched.
- **FR-4 Preservation.** Reused agents receive only metadata, title, capabilities, instructions and skill assignments. `updateExistingAgents` is ignored with a warning.
- **FR-5 Secure defaults.** Studio hires omit `dangerouslySkipPermissions` / `dangerouslyBypassApprovalsAndSandbox`. Other presets keep their current behavior. Changing that is a separate operator security decision.
- **FR-6 Intake.** Inputs: title, brief, workflow, depth, scope, Gate 1 applicability, project (B/C), and a client `requestKey`. The target must be a Studio company (wizard manifest preset `studio`).
- **FR-7 Safe creation.** All issues are created unassigned. Blockers, approval stages and the `studio-request` document are verified by read-back. Assignees are applied last, with Discovery last. A failure starts nothing. Resubmitting the same `requestKey` converges on the same tree (idempotent); an existing assignee is never taken over.
- **FR-8 Gates.** A gate is an issue with one native `approval` stage whose only participant is the operator. A gate whose stage is missing after creation fails the request. Delegated and automatic modes are rejected until an operator-approved authority matrix exists.
- **FR-9 Delivery release.** Delivery is created by `studio-release-delivery` only when Gate 2 is `done` with `executionState.status = completed`, `lastDecisionOutcome = approved`, the approval stage id in `completedStageIds`, and the stage's sole participant equals the operator recorded in the request. A build also requires an eligible non-author Code Reviewer. Since 0.9.6 the release also creates Implementation, Code review and QA verification with native blockers in front of Delivery, requires an eligible Software Engineer, and resumes after an interruption.
- **FR-10 Eligibility.** Intake and release require the CEO (and any assignee) to be natively `active`/`idle`/`running`/`error`; otherwise they refuse before creating anything.
- **FR-11 Portability.** Distribution is the plugin package plus a native company export of an idle Studio company, exporting only Studio-authored (`catalog`) skills. Process rules that agents need live in the CEO's skill, because company documents are not exported.
- **FR-12 Process guidance.** `studio-workflow` ships workflow, depth, artifact-policy and handoff guidance and an authority matrix (version 1, **draft, not operator-approved**).

Non-functional: native-first (no scheduler, orchestrator, state store, model registry or retry controller); language-neutral templates; no secrets or run history in templates or exports; fork discipline (new files; edits recorded in `myCHANGELOG.md`); target Paperclip `v2026.1106.0`; no Core change.

## 5. Acceptance and status

| ID | Criterion | Status |
|---|---|---|
| AC-1 | Studio preset assembles with FR-1 inventory; market-researcher primary | Tested |
| AC-2 | Idle provisioning: paused unassigned routines, no assignment/watchdog/wake, no CEO timer, no bypass flags, handoff on explicit start | Tested; **host-verified** (fresh, reused, governed-approval) |
| AC-3 | Non-idle presets unchanged | Tested |
| AC-4 | Reused agents never receive adapter/runtime patches | Tested |
| AC-5 | Plan builder: workflow × scope × gate truth table; invalid input rejected | Tested |
| AC-6 | Intake safe and idempotent: failed gate/document/lost response starts nothing and resumes | Tested; **host-verified** (tree, policies, release order, resubmission) |
| AC-7 | Gate behavior on a real host: operator approval completes the stage; agent attempts recorded | **Host-verified**; limits in §6 |
| AC-8 | Delivery released only after recorded operator approval; refused after policy tampering | Tested; **host-verified** |
| AC-9 | Native export/import fidelity (roles, reporting, skills, routine + trigger, zero runs, no secrets/local paths) | **Host-verified** (one documented gap: company docs) |
| AC-10 | typecheck, tests, production build, version alignment | Passed (see delivery report) |
| AC-11 | Release artifact with checksum; exact install on the dedicated instance with rollback | Artifact **done**; installation **not done** (needs separate authorization) |

Acceptance levels reached: **Wizard Ready** (yes) · **Template Ready** (yes, on stock 2026.1106.0, isolated) · **Installation Ready** (no) · **Provider / Agent / Workflow Ready** (no, outside authority).

## 6. Enforcement classification (host evidence)

| Control | Result |
|---|---|
| Only the operator can approve a gate stage | **Host-enforced**: an agent marking a gate done only moved it to `in_review`; the operator's approval recorded `completed/approved` |
| Operator-recorded Gate 2 approval before Delivery exists | **Studio-enforced** at the wizard release path (reads runtime state) |
| Blockers keep blocked work idle | **Host-enforced** (host runs: only Discovery's assignee ran) — but agents may clear blockers |
| Agent edits blockers, strips a gate's policy, then closes the gate | **Not prevented by Paperclip** (probed). The release path refuses afterwards; prototype/discovery-phase issues are not protected |
| Agent creates new unblocked issues | **Not prevented** (probed) |
| Depth, artifact policy, handoffs | **Prompt-level guidance**, not a security boundary |
| Merge/deploy authorization (E2) | **Deferred**; repository settings own it |

Consequence: a `build` request is released to production work only through the operator-approved path, but the Studio cannot stop a misbehaving agent from acting outside it. Treat any pilot as restricted: approved discovery/prototype work, or an isolated disposable repository, until stronger host enforcement exists.

## 7. Non-goals (R1)

Navigator, Workflow Explorer, explainable-failure UI, governed self-remediation, delegated/automatic authority, native `workflows`/`cases`/`decisions`, language features, budget automation beyond native settings, Core or Security Fork work, fixing AI-connection blockers, building any MVP.

## 8. Decisions

| ID | Decision |
|---|---|
| D-1 | Gates are native issues with an operator approval stage; Delivery is created after a verified decision, not unblocked by a blocker. |
| D-2 | Idleness is a preset flag; other presets keep upstream behavior. |
| D-3 | `updateExistingAgents` is ignored globally and its control removed. |
| D-4 | One new role and one new module; everything else reused. |
| D-5 | Plugin 0.9.0 (package and manifest aligned), template 0.2.0. |
| D-6 | Studio hires omit permission-bypass flags (secure native defaults). |
| D-7 | Delegated and automatic gates are restricted, not implemented. |
| D-8 | Process rules travel in the CEO skill; company docs are same-host convenience. |
| OD-1 (open) | Operator approval of an authority matrix before delegated/automatic modes. |
| OD-2 (open) | Whether non-Studio presets should also drop permission-bypass flags. |
