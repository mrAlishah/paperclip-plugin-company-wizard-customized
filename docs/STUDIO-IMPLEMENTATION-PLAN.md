# Company Wizard Studio R1 — Consolidated Execution Plan

Status: **executed** · Date: 2026-11-27 · Supersedes the first draft after the independent review ([STUDIO-PLAN-REVIEW.md](STUDIO-PLAN-REVIEW.md)). Results: [STUDIO-R1-DELIVERY-REPORT.md](STUDIO-R1-DELIVERY-REPORT.md).

Spec: [STUDIO-PRODUCT-SPEC.md](STUDIO-PRODUCT-SPEC.md) · Architecture: [STUDIO-ARCHITECTURE.md](STUDIO-ARCHITECTURE.md)

## 1. Implementation authority (consolidated)

Granted for R1 by the engineering-lead instruction: dependency installation from the existing lockfile; in-scope spec, code, template and test changes; testing, debugging and refactoring; coherent local commits on `feat_studio_rebuild`; production packaging; a new dedicated provider-free validation instance isolated from existing installations and credentials; a protected local source reference and Git bundle in a new recovery location.

Not granted (separate scoped authorization): any push, merge, publish or deploy; changes to existing installations, company data or provider credentials; installing 0.9.0 on the Personal Studio; persistent provider authentication or verification probes; DG10; real multi-agent workflows; changes to Paperclip Core or Personal-SoT.

## 2. Operational prerequisites

| ID | Prerequisite | State |
|---|---|---|
| OP-1 | Toolchain; baseline recorded | Done (4 baseline failures were one macOS symlink bug, fixed) |
| OP-2 | Isolated provider-free instance at the exact host version | Done (stock `2026.1106.0`, loopback, empty `HOME`, minimal `PATH`) |
| OP-3 | Provider-free ready agents for the positive gate path | Done via native `process` adapter on the disposable instance |
| OP-4 | Dedicated instance healthy; previous package and checksum preserved for rollback | Observed read-only; 0.8.5 tarball preserved |
| OP-5 | Native provider sign-in works persistently on the dedicated instance | **Blocked** (outside authority) |

## 3. Work packages (all complete unless stated)

| WP | Outcome | Evidence |
|---|---|---|
| 0 Baseline | Install; typecheck/tests/logic baseline | 4 failing → root cause fixed |
| 1 Idle provisioning | Paused unassigned routines, deferred assignments/watchdog, no CEO timer, no bypass flags, no module issues, explicit handoff; reused agents never patched | Unit + worker specs; host runs (fresh, reused, governed) |
| 2 Template | `market-researcher`, `studio-workflow`, `studio` preset; displaced owners converted to fallbacks | Template spec + full assembly matrix |
| 3 Intake | Pure builder; verified, idempotent runner; actions; form | Logic + worker specs; host e2e |
| 4 Delivery release | Delivery created after verified operator Gate 2 approval | Logic + host (approval, refusal, tampering) |
| 5 Portability | Self-contained CEO skill; export recipe; import comparison | Host export/import |
| 6 Release | Versions aligned; production build; packed manifest inspected; checksums; export artifact | Release directory |
| 7 Recovery | Source tag and Git bundle in a new location | Delivery report |
| Deferred | Installation on the Personal Studio, provider sign-in, DG10, real workflows, Navigator and later items | Not authorized / not needed for R1 |

## 4. Review findings → resolution

| # | Finding | Resolution |
|---|---|---|
| 1 | Idle provisioning could wake or omit a required routine | Idle flag defers all assignments; routine staged paused/unassigned with owner handoff; reused routines untouched; host-verified incl. governed hires |
| 2 | Intake started Discovery early; resubmit duplicated | Create unassigned → verify → release Discovery last; `requestKey` marker makes it resumable |
| 3 | Gate and review guarantees exceeded evidence | Human gates only; delegated/auto restricted; Delivery created only after verified operator approval; Code Reviewer required for build; limits documented |
| 4 | Form lacked project/operator route | Project binding required for B/C; Studio-only target check; wired through onboarding, shell, history and board-action list; prototype-only requires Gate 1; **UI not browser-verified** |
| 5 | Export recipe could be incomplete | Include company, agents, projects, issues, skills; export Studio-authored skills only; compared roles, reporting, skills, routine + trigger; docs gap documented and mitigated |
| 6 | Version mismatch and obsolete assertions | Package and manifest aligned with a test; obsolete tests replaced; packed manifest inspected |
| 7 | Operational track authorization/cost gap | Separated provider-free validation (done) from operational steps (not authorized); no probes, inference or real agents |

## 5. Stop conditions (applied)

Stop and report if: a requirement needs a Core change or a competing scheduler/state store; an unexplained run, probe or provider call appears; a permission is denied; a non-approved instance would be touched; scope grows. None triggered. The agent-edit-blockers finding was resolved inside Wizard scope (release path) rather than by a Core change.

## 6. Next steps (each needs its own authorization)

1. Exercise 0.9.0 on a copy of, or the actual, Personal Studio build (`+2601` fork) with a smoke and rollback to 0.8.5.
2. Resolve native sign-in (OP-5), then DG10: one agent, named model, probe and task caps, timeout, rollback.
3. Browser-drive the request form and release panel.
4. Decide OD-1 (authority matrix) and OD-2 (bypass flags for other presets).
5. Only then consider Navigator or other evidence-driven extensions.
