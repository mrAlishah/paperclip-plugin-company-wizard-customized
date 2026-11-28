# Studio operations (Company Wizard Suite)

Operator-facing procedures for a company provisioned with the `studio` preset. It covers only what the Suite configures. Platform limits that shape these procedures are listed separately in [STUDIO-EXTERNAL-FINDINGS.md](STUDIO-EXTERNAL-FINDINGS.md); the Suite does not repair them.

## Status words
**Configured** = the template/provisioning sets it. **Offline-tested** = repository tests pass without a provider. **Runtime-verified** = observed in a real run (state which). Instructions to agents are **not** enforcement.

## Studio Navigator
An optional specialist (`studio-navigator`) included in the studio preset. Ask it, in Persian or English, what is going on: status, why something is blocked, what to do next.

| Setting | Value | Status |
|---|---|---|
| Heartbeat / schedule | off; answers only when you message it (native Agent Chat) | configured |
| Reports to | nobody (independent of the CEO; works while the CEO is paused) | configured, offline-tested |
| Create agents / create skills | off | configured, offline-tested |
| Run timeout | 600 s | configured, offline-tested |
| Skills | none | offline-tested |
| Model / effort / connection | not set by the template; you choose them (it inherits your native defaults) | by design |
| Read-only | **instructions only** (GET calls, no secrets, no wakes). Not host-enforced | runtime-verified once in a prior session (non-mutating), not enforced |

How: Agents > Studio Navigator > Chat. Resume it only for the question and pause it afterwards; one answer is about one run (~1-3 min).
A Navigator created by hand before this template is not matched by a later "Update existing company" run (matching uses the `templateRole` marker); the update would hire a second one. Remove or re-tag the hand-made one first.

## Skill budget per agent
Each assigned skill adds roughly 170 bytes to a launch argument the runner caps at 4096 bytes (see external findings F1). The Suite therefore:
- keeps every agent at 12 skills or fewer (tested on the studio preset);
- installs **no fallback skills** while a primary owner is present: `studio-workflow` declares `"fallbackSkills": "primary-only"`. Effect on the studio preset: CEO 12 to 2 template skills (the platform adds its own), Engineer 14 to 9, Product Owner 4 to 1.
- trade-off: if a primary role's hire is still pending, nobody covers its capability until you approve it. Approve the specialists a request needs, or remove the flag from the module to restore the old safety-net behaviour (then re-check the budget).

## Delivery hand-off rules
The Delivery issue now names the independent Code Reviewer and states: reviews and re-reviews go to that agent, never to the author; no reassigning back to the implementer; one active task at a time; no tasks for paused or unapproved agents; label test evidence as real browser or DOM simulation; when blocked, comment once and stop. These are agent instructions. In one demo the CEO still broke an equivalent rule, so verify assignees yourself before resuming agents.

## Operating procedure (carry into every project)
1. Everything stays paused except the one agent you need; confirm the status reads `paused`, not `pausing`.
2. Count runs yourself; the platform has no company-wide run cap.
3. A specialist whose manager is paused does not run: set Reports to > No manager while the CEO is paused.
4. An issue with a Recovery card needs your Retry/Reassign before its assignee is resumed.
5. Gates are yours; record them with a comment (the UI status menu cannot do this on its own).
6. Real-browser acceptance is yours (Claude in Chrome or a script run outside the agent sandbox); agents provide DOM-level tests only.

## What is not verified
Navigator provisioning through the Wizard on a live host, the new skill policy in a real hire, and the Delivery text in a real run are offline-tested only. A real-runtime validation needs a separately authorized run and probe budget.
