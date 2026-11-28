# Studio operations (Company Wizard Suite)

Operator-facing procedures for a company provisioned with the `studio` preset. It covers only what the Suite configures. Platform limits that shape these procedures are tracked only in the canonical Personal-SoT register; [STUDIO-EXTERNAL-FINDINGS.md](STUDIO-EXTERNAL-FINDINGS.md) maps them to their PC ids. The Suite does not repair them.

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
### Navigator identity and adoption
Identity is the native `templateRole` marker, never a display name.
- A marked Navigator is reused on every later run (settings, model, effort and connection are left alone).
- A hand-made agent named like the Navigator is **not** adopted and no duplicate is hired: the run warns and lists the candidate id(s). Several candidates, or several marked agents, are listed and left untouched.
- To adopt a hand-made Navigator explicitly, run the update with `adoptAgents: {"studio-navigator": "<agent id>"}`. It must be unmarked and have the Paperclip role `general`. Adoption only adds the marker; it never renames the agent or changes its model, effort, connection, runtime or permissions. Instructions are then synced like any managed agent (a pending hire keeps its submitted configuration).

### After importing the Master Template
Native import keeps the Navigator's missing manager, timeout and heartbeat settings but **resets agent and skill creation permissions to on** (candidate finding A). After an import, open Agents > Studio Navigator > Permissions / Trust and switch off "Can create new agents" and "Can create/import skills". Imported agents arrive paused; nothing runs until you resume one.

### Independent review on Delivery
Releasing Delivery sets a native review stage whose only participant is the Code Reviewer; Paperclip excludes the executor. It is read back, and if it is not persisted nothing starts. It governs completing the Delivery issue only. Review issues the CEO creates for individual changes remain covered by the hand-off rules (instructions), so keep verifying their assignees.

## Skill budget per agent
Each assigned skill adds roughly 170 bytes to a launch argument the runner caps at 4096 bytes (PC-06 in the canonical platform findings register). The Suite therefore:
- keeps every agent at 12 skills or fewer (tested on the studio preset);
- installs **no fallback skills** while a primary owner is present: `studio-workflow` declares `"fallbackSkills": "primary-only"`. Effect on the studio preset: CEO 12 to 2 template skills (the platform adds its own), Engineer 14 to 9, Product Owner 4 to 1.
- trade-off: if a primary role's hire is still pending, nobody covers its capability until you approve it. Approve the specialists a request needs, or remove the flag from the module to restore the old safety-net behaviour (then re-check the budget).

## Delivery hand-off rules
The Delivery issue now names the independent Code Reviewer and states: reviews and re-reviews go to that agent, never to the author; no reassigning back to the implementer; one active task at a time; no tasks for paused or unapproved agents; label test evidence as real browser or DOM simulation; when blocked, comment once and stop. These are agent instructions except for the native review stage on the Delivery issue itself. In one demo the CEO broke an equivalent rule for a child issue, so verify assignees yourself before resuming agents.

## Operating procedure (carry into every project)
1. Everything stays paused except the one agent you need; confirm the status reads `paused`, not `pausing`.
2. Count runs yourself; the platform has no company-wide run cap.
3. A specialist whose manager is paused does not run: set Reports to > No manager while the CEO is paused.
4. An issue with a Recovery card needs your Retry/Reassign before its assignee is resumed.
5. Gates are yours; record them with a comment (the UI status menu cannot do this on its own).
6. Real-browser acceptance is yours (Claude in Chrome or a script run outside the agent sandbox); agents provide DOM-level tests only.

## What is not verified
Verified on isolated provider-free hosts: Navigator provisioning, skill counts, export and import, re-provisioning, and persistence of the Delivery review stage. Not verified: any real agent run, the review stage completing a real Delivery, and the skill policy under real work. That needs a separately authorized run and probe budget.
