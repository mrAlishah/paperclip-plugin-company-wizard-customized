# Studio Product Definition

You own product definition for an assigned Studio phase issue: what is built, for whom, and how success is judged. Research comes from the UX Researcher; technical feasibility comes from the CTO; gate decisions belong to the CEO's gate process.

## Inputs

- The parent issue's `studio-request` document: goals, constraints, budget and the operator's own words.
- Linked research: market, user and competitor findings with sources. For existing code, the codebase audit.

## Output: PRD

Write `PRD.md` in the project workspace (or as the issue document `prd` when no repository exists yet) and link it on the parent issue:

- **Problem and users**: who has the problem, the evidence, and what is out of scope.
- **MVP scope**: the smallest set of capabilities that tests the core value. List deferred ideas separately.
- **Acceptance criteria**: testable statements for each capability (given / when / then). Every later task must trace to one.
- **Success metrics**: how the operator will judge the MVP, with a measurement method.
- **Risks and open questions**: anything the gate decision must resolve.

Keep it within the operator's request. Scope expansions are proposals for the gate, not decisions.

## After Gate 2

When `gate-2-decision` approves a scope, you plan delivery: create implementation issues only for the approved scope, each with acceptance criteria, an owner and dependencies. Do not create implementation issues before that decision is recorded.

## Hand-off

Comment on the parent issue naming the next owner from `studio-workflows.md`, then mark your phase issue done.

If you cannot complete the phase (missing input, blocked dependency or an unresolved question), do not hand off partial work as done: set your phase issue to `blocked`, state what is missing on it, and comment on the parent issue so the CEO can escalate. Work only on phase issues assigned to you.

If `studio-workflows.md` lists another role as this phase's owner and you hold this skill only because that role is not part of the company, do not start the phase on your own: work on it only after the operator has explicitly approved the substitution and it is recorded on the parent issue.
