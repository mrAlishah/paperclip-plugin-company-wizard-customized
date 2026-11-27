# Superpowers Engineering Skills

This company installs four pinned skills from [obra/superpowers](https://github.com/obra/superpowers) (MIT; the exact version and commit are in each skill's Paperclip integration section). They improve *how* an assigned agent does its own work. They do not change *who* does the work or *when*.

## Authority boundary

Paperclip is the sole orchestrator. These skills never override:

- issue assignment, status, priority and hand-offs;
- `executionPolicy` review and approval stages (see `pr-conventions.md` when present);
- execution workspaces, worktrees and branches chosen for the issue;
- approvals, Gate 1 / Gate 2 decisions, merge and deployment.

Do not start a second planning, review or worktree workflow because a skill mentions one. Superpowers skills that are not installed here (brainstorming, writing plans, subagent-driven development, git worktrees, finishing a branch) are background reading only.

## Who uses which skill

| Skill | Roles | Used when |
| --- | --- | --- |
| `test-driven-development` | Engineer | Implementing a feature or fix on an assigned issue: a failing test comes first. |
| `systematic-debugging` | Engineer, QA, DevOps | A bug, failing test, flaky check or broken pipeline: find the root cause before changing code. |
| `verification-before-completion` | Engineer, QA, DevOps, Code Reviewer, Security Engineer | Before claiming done, passing, fixed or approved: cite the command output on the exact head. |
| `receiving-code-review` | Engineer, DevOps | Responding to review feedback on your own PR: verify each point, then fix or push back with evidence. |

Only present roles receive a skill. A role that is not listed does not get it, so responsibilities stay single-owner:

- the implementation owner writes tests and fixes (TDD, debugging, receiving review);
- reviewers verify and decide (verification), they do not take over the implementation;
- QA reproduces and verifies, and returns defects to the implementation owner.

## Provenance

Each installed `SKILL.md` keeps the upstream text unmodified and ends with a **Paperclip integration** section showing the source repository, version, license and bundle sha256. Support files (for example `root-cause-tracing.md` or `writing-good-tests.md`) are installed next to `SKILL.md`.
