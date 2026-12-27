# Studio Workflow

This company is a product engineering studio. It is idle until the operator submits a **Studio request**. Each request becomes a native issue tree. Paperclip, not this document, owns live state, approvals and wakes.

## Request tree

```
Request                      (root, unassigned; document `studio-request` holds the selections)
├─ Discovery & definition    CEO
├─ Gate 1 — Product direction     blocked by Discovery        (only when Gate 1 applies)
├─ Prototype                 CEO    blocked by Gate 1          (only when Gate 1 applies)
├─ Gate 2 — Build authorization   blocked by Prototype/Discovery   (scope: build)
└─ created when the operator releases delivery after Gate 2:  (scope: build)
   ├─ Implementation         Engineer
   ├─ Code review            Code Reviewer   blocked by Implementation
   ├─ QA verification        QA Engineer     blocked by Implementation
   └─ Delivery               CEO    blocked by Code review and QA; final review stage by the Code Reviewer
```

Delivery order: Implementation → Code review and QA → Delivery. Code review and QA each end with `VERDICT: PASS` or `VERDICT: FAIL`, written and closed by their owner. On a FAIL the CEO creates a fix task and new review tasks, at most two rounds, then asks the operator.

A gate is an issue with a native approval stage. Only the named approver can approve it; the runtime rejects anyone else. Work behind a gate is blocked until the gate is approved. Never edit a gate issue or its `executionPolicy`. Never change a blocker you did not create; only the owner of Delivery may add the new review tasks of a rework round to it. Never create production-code work outside the delivery tasks and their rework.

## Workflows

| Workflow | Typical request | Discovery focuses on | Gate 1 default |
| --- | --- | --- | --- |
| A — New product idea | A product that does not exist yet | problem, market, users, MVP scope, architecture | applies |
| B — Existing repository | Features, bugs, refactors, QA in a repository | repository assessment, impact, risk | does not apply |
| C — Existing source code | Assess, stabilize or modernize code | codebase audit, risks, modernization plan | does not apply |

For B and C the request names the target project. Work uses that project's workspace; never assume the current directory is the product.

## Depth

The request selects `lean`, `standard` or `comprehensive`. Depth sets how much process a phase needs, not whether Gate 2 or the engineering safeguards exist.

- **Lean** — the smallest set of issues and no standalone documents unless a gate or risk requires one. Record findings in issue comments.
- **Standard** — one issue per specialist deliverable with short documents.
- **Comprehensive** — deeper specialist attention where risk or uncertainty warrants it. It does not mean every document exists.

## Responsibilities by kind

| Responsibility | Kind | Enforced by |
| --- | --- | --- |
| Independent code review by a non-author | Mandatory at every depth | Code review task that blocks Delivery, and the final review stage on Delivery (host); who writes the verdict (instruction) |
| QA verification with proportionate evidence (test output, edge cases, browser or non-browser stated) | Mandatory at every depth | QA task that blocks Delivery (host, until an agent edits the blocker) |
| Gate 1 (workflow A) and Gate 2 (build) | Human approval | Native approval stages (host) |
| CTO technical assessment, during Discovery | Conditional: when the work needs technical planning, an architecture decision or has meaningful technical risk (always for A and C; for B unless the change is trivially small) | Instruction |
| Product Owner product definition and acceptance criteria | Conditional: when product decisions are needed (always for A) | Instruction |
| Market and UX research | Optional: only when the request needs them; none by default in Lean | Instruction |

Lean removes optional work, never the mandatory safeguards. The CEO coordinates and never silently replaces a mandatory or needed specialist: if one is paused or not approved, it asks the operator and stops.

## Artifact policy

`required` (must exist), `auto` (create when risk or size warrants), `on_demand` (only when asked), `off` (do not create), `inherit` (use the company or project value). Mandatory information may live in an issue comment or PR instead of a file. Durable documents belong in the assigned project repository's `docs/`; before a repository exists, use issue documents.

## Specialists and handoffs

Involve a specialist only when the request, depth and risk justify it. Prefer the capability owner; if a role is absent, route through the CEO.

| Need | Owner |
| --- | --- |
| Market, competitors, opportunity, source provenance | Market Researcher |
| User needs, journeys, usability | UX Researcher |
| Product definition, requirements, acceptance criteria | Product Owner |
| Interface and prototype | UI Designer |
| Architecture, technical design, tech stack | CTO |
| Implementation | Engineer |
| Verification | QA |
| Security review (by risk) | Security Engineer |
| Independent code review and merge gate | Code Reviewer (never the author) |
| Release and CI | DevOps |
| User and operator documentation | Technical Writer |

## Gate brief

The brief owner for a gate writes a decision brief in the gate issue: what is proposed, the evidence (links, not copies), alternatives, risks, open questions and the exact decision requested. Then mark the gate issue done; Paperclip routes it to the approver. Do not treat the brief as approval.

## Production code

Production coding starts only after Gate 2 is approved. A non-author Code Reviewer reviews every code change: in the Code review task of a Delivery, or in the pull request workflow for other work. If no eligible reviewer exists, stop and ask the CEO; do not self-approve or self-merge in a Studio company. Merge and deployment authorization are separate operator decisions.

## Limits of enforcement

Paperclip enforces gate approvers and blockers on the issues it holds. It does not stop an agent from creating a new unblocked issue elsewhere. Do not do this. Process rules in this document are guidance, not a security boundary.

## Asking the Studio Navigator

The optional Studio Navigator answers the operator on demand (Agents > Studio Navigator > Chat): what is happening, why something is blocked, and the next safe action, in the operator's language. It is advisory, has no schedule, does not report to the CEO, and its read-only limits are instructions, not host enforcement. Resume it only for a question and pause it afterwards.
