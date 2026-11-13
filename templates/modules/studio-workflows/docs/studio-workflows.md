# Studio Workflows

The studio is **idle until the operator submits a request** (the "Submit a Studio request" issue). The CEO then classifies the request into one of the three workflows below and runs it through Paperclip issues: one parent issue per request, one child issue per phase.

## Ownership and hand-off rules

- Every phase has exactly **one owner** (the Owner column). Other roles may be consulted on the owner's issue; they do not open parallel issues for the same work.
- A phase ends when its output is linked on the parent issue and its issue is done. The CEO then opens the next phase for the next owner. Agent-owned issues wait in `backlog` until their phase starts.
- Defects return to the implementation owner. Reviewers verify and decide; they do not take over the implementation.
- Review and merge follow the issue's `executionPolicy` and `pr-conventions.md`. Superpowers skills shape how an owner works, never who owns a phase.
- The board operator is involved for gate decisions in `human` mode and for escalations, not for technical corrections.
- Gate positions and modes are defined in `studio-gates.md`. No production code is written before Gate 2 records an approved scope.

## Role coverage

| Studio responsibility | Role |
| --- | --- |
| Supervision, gates, executive reporting | `ceo` |
| Product definition, backlog, delivery planning | `product-owner` |
| Market, user and innovation research; user flows | `ux-researcher` |
| UI design, screens and interactive prototype | `ui-designer` |
| Architecture, technical design, implementation plan | `cto` |
| Frontend and backend implementation | `engineer` |
| Test strategy and verification | `qa` |
| Threat modeling and security review | `security-engineer` |
| Non-author code review and merge gate | `code-reviewer` |
| CI, dependencies, release preparation | `devops` |
| Documentation, user guides, What's New | `technical-writer` |

When a phase owner is not hired, is pending approval, paused or blocked, the phase stops: the CEO records the blocker on the parent issue and escalates to the operator. Another role, including the CEO, takes the phase only with the operator's explicit, recorded approval. One phase never has two owners.

## Workflow 1 — New Idea → MVP

| # | Phase | Owner | Output | Hand-off to |
| --- | --- | --- | --- | --- |
| 1 | Intake and classification | `ceo` | Parent issue with `studio-request` document | `ux-researcher` |
| 2 | Problem, market and user discovery | `ux-researcher` | `MARKET-ANALYSIS.md`, research notes with sources | `product-owner` |
| 3 | Product definition and PRD | `product-owner` | PRD with acceptance criteria and MVP scope | `cto` |
| 4 | Architecture and technical design | `cto` | `ARCHITECTURE.md`, `TECHNICAL-DESIGN.md`, `IMPLEMENTATION-PLAN.md` | `ceo` |
| 5 | Gate 1 — product direction | `ceo` | `gate-1-decision` document, executive decision brief | `ux-researcher` |
| 6 | User flows | `ux-researcher` | User flows and journey map | `ui-designer` |
| 7 | MVP screens and interactive prototype | `ui-designer` | Screen drafts, prototype link where supported, design rationale | `ceo` |
| 8 | Gate 2 — build authorization | `ceo` | `gate-2-decision` document with approved scope | `product-owner` |
| 9 | Sprint and task planning | `product-owner` | Implementation issues within the approved scope | `engineer` |
| 10 | Implementation | `engineer` | PRs with tests on their originating issues | `qa` |
| 11 | Verification | `qa` | Verification evidence on each issue | `code-reviewer` |
| 12 | Code review and merge | `code-reviewer` | Merged PRs | `devops` |
| 13 | Release preparation | `devops` | Release notes, deployment readiness (deploy only with operator approval) | `technical-writer` |
| 14 | Documentation | `technical-writer` | User guide and What's New | `ceo` |
| 15 | Sprint report | `ceo` | Status report with links and verified screenshots where available | operator |

Security: the `security-engineer` adds a threat model during phase 4 on the `cto`'s issue and a security review stage for security-relevant PRs; it does not own a separate phase.

## Workflow 2 — Existing Repository/Fork → Development

| # | Phase | Owner | Output | Hand-off to |
| --- | --- | --- | --- | --- |
| 1 | Intake and classification | `ceo` | Parent issue with `studio-request` document | `engineer` |
| 2 | Codebase onboarding audit | `engineer` | `CODEBASE-AUDIT.md`: architecture, conventions, tests, debt | `product-owner` |
| 3 | Change definition | `product-owner` | Requested features or fixes with acceptance criteria | `cto` |
| 4 | Technical design | `cto` | `TECHNICAL-DESIGN.md` and `IMPLEMENTATION-PLAN.md` | `ceo` |
| 5 | Gate 1 — product direction, when the change alters product direction or UX | `ceo` | `gate-1-decision` document | `ceo` |
| 6 | Gate 2 — build authorization | `ceo` | `gate-2-decision` document with approved scope | `product-owner` |
| 7 | Task planning | `product-owner` | Implementation issues within the approved scope | `engineer` |
| 8 | Implementation and debugging | `engineer` | PRs with tests on their originating issues | `qa` |
| 9 | Verification | `qa` | Verification evidence | `code-reviewer` |
| 10 | Code review and merge | `code-reviewer` | Merged PRs | `devops` |
| 11 | Release preparation | `devops` | Release notes, readiness | `technical-writer` |
| 12 | Documentation | `technical-writer` | Docs and What's New | `ceo` |

Gate 1 may be recorded as not applicable only when the operator's request says the change does not alter product direction or UX. For forks, keep divergence from upstream low and isolate customizations.

## Workflow 3 — Existing Source Code → Stabilization and Modernization

| # | Phase | Owner | Output | Hand-off to |
| --- | --- | --- | --- | --- |
| 1 | Intake and classification | `ceo` | Parent issue with `studio-request` document | `engineer` |
| 2 | Codebase assessment | `engineer` | `CODEBASE-AUDIT.md` with risk hotspots and test gaps | `security-engineer` |
| 3 | Security assessment | `security-engineer` | Threat model and security findings; dependency audit evidence comes from `devops` on this issue | `cto` |
| 4 | Stabilization and modernization plan | `cto` | `IMPLEMENTATION-PLAN.md`: characterization tests first, risk-ranked increments | `product-owner` |
| 5 | Prioritization | `product-owner` | Ordered increments with acceptance criteria | `ceo` |
| 6 | Gate 2 — build authorization | `ceo` | `gate-2-decision` document with approved increments | `engineer` |
| 7 | Characterization tests and increments | `engineer` | PRs that keep the system releasable | `qa` |
| 8 | Verification | `qa` | Regression evidence | `code-reviewer` |
| 9 | Code review and merge | `code-reviewer` | Merged PRs | `devops` |
| 10 | Release preparation | `devops` | Release notes, readiness | `technical-writer` |
| 11 | Documentation | `technical-writer` | Migration and operator notes | `ceo` |

Gate 1 applies only when a modernization step changes product behavior or UX; the CEO then runs it before that step's design work.
