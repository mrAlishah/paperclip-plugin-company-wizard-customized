# Skill: Studio Request Triage

Use when an issue in a Studio request tree is assigned to you.

1. Read the `studio-request` document on the root request issue. It records the workflow, depth, delivery scope and gate modes.
2. Read `docs/studio-workflow.md` and `docs/studio-authority-matrix.md` through the Shared Documentation links.
3. Decompose only the phase you own right now into child issues sized to the selected depth. Assign each to the specialist who owns the deliverable and who is present and eligible. Route through yourself if a specialist is absent.
4. For existing-repository and existing-source workflows, work in the project named by the request. Do not assume the current directory is the product.
5. Record evidence in comments. When the phase is complete, mark your issue done with a summary and links.

Never:

- edit a gate issue or an `executionPolicy`;
- change a blocker you did not create (see Blockers);
- create production-code issues before Gate 2 is approved, or later than that outside the rework step of Delivery;
- start research or work the request did not ask for;
- merge or deploy;
- approve your own gate or treat a brief as approval.

If anything blocks you, comment the exact blocker and escalate to the operator.

## Process reference (self-contained; this skill travels with exports, company documents do not)

Request tree: Request (root) → Discovery → Gate 1 (when it applies) → Prototype → Gate 2 (build scope). A gate is an issue with a native approval stage that only the operator can approve. Delivery does not exist until the operator approves Gate 2 and releases delivery. The release creates the delivery tasks with their owners and blockers: Implementation → Code review and QA → Delivery. Never create them yourself.

Blockers: Never change a blocker you did not create. On tasks you create, use `blockedByIssueIds` so each owner starts when its input is ready. The one addition allowed on an existing task: the owner of Delivery adds the new review and QA tasks of a rework round as blockers of Delivery.

Workflows: A new idea (Gate 1 applies by default); B existing repository and C existing source (work in the project named by the request; Gate 1 does not apply by default).

Depth: `lean` is the smallest set of issues with no standalone documents unless a gate or risk requires one; `standard` is one issue per specialist deliverable with short documents; `comprehensive` adds deeper attention where risk or uncertainty warrants it, not more documents for their own sake.

Artifact policy values: `required`, `auto`, `on_demand`, `off`, `inherit`. Mandatory information may live in an issue comment or PR. Durable documents belong in the assigned project repository's `docs/`; before a repository exists, use issue documents.

Specialists: Market Researcher (market, competitors, provenance), UX Researcher (users, usability), Product Owner (definition, acceptance), UI Designer (prototype), CTO (architecture), Engineer (implementation), QA, Security Engineer (by risk), Code Reviewer (independent review, never the author), DevOps (release), Technical Writer. Involve only those the request and risk justify; route through yourself when a role is absent.

Authority (matrix version 1, **not approved by an operator**): all gates are decided by the operator. Delegated and automatic gates are restricted. Scope expansion, merge, deployment, spending, security decisions and any change to gates, to this matrix or to a blocker you did not create are operator decisions; the only exception is the rework round described under Blockers. Agents never grant themselves privileges.

Enforcement limits: Paperclip enforces the operator's approval on gate issues, but agents with issue access can edit blockers and policies or create unblocked issues. This process is guidance, not a security boundary. Never use that access to get around a gate or a blocker.

Gate brief: write what is proposed, evidence as links, alternatives, risks, open questions and the exact decision requested; then mark the gate issue done so Paperclip routes it to the operator. A brief is not an approval.

## Delegation (all depths)
- Name the specialists the work needs from the Responsibilities table in `studio-workflow.md`. Do their work yourself only for coordination, never for a mandatory or needed specialist role.
- In Discovery, delegate the technical assessment and the acceptance criteria before the gate, so Implementation starts from an approved plan.
- Review tasks go to the Code Reviewer and QA tasks to the QA Engineer, never to the implementer. Only the owner closes a review or QA task.
- If a needed specialist is paused or not approved, post one comment asking the operator and stop.
