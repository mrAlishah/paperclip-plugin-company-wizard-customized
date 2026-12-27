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
| Model / effort | not set by the template; it inherits the host's Codex default | by design |
| Connection | your default OpenAI account in the company | configured, offline-tested |
| Read-only | **instructions only** (GET calls, no secrets, no wakes). Not host-enforced | runtime-verified once in a prior session (non-mutating), not enforced |

How: Agents > Studio Navigator > Chat. Resume it only for the question and pause it afterwards; one answer is about one run (~1-3 min).
### Navigator identity and adoption
Identity is the native `templateRole` marker, never a display name.
- A marked Navigator is reused on every later run (settings, model, effort and connection are left alone).
- A hand-made agent named like the Navigator is **not** adopted and no duplicate is hired: the run warns and lists the candidate id(s). Several candidates, or several marked agents, are listed and left untouched.
- To adopt a hand-made Navigator explicitly, run the update with `adoptAgents: {"studio-navigator": "<agent id>"}`. It must be unmarked and have the Paperclip role `general`. Adoption only adds the marker; it never renames the agent or changes its model, effort, connection, runtime or permissions. Instructions are then synced like any managed agent (a pending hire keeps its submitted configuration).

New computer: see [STUDIO-SETUP.md](STUDIO-SETUP.md).

## Standard agent settings (template 0.4.0)
Set in `templates/presets/studio/preset.meta.json` -> `provisioning.agents`. They apply to new hires only; existing and pending agents keep their settings.

| Agents | Runs on | Timeout |
|---|---|---|
| CEO, CTO, Code Reviewer | Claude Sonnet 5.6 | 600 s |
| Technical Writer | Claude Haiku 5.5 | 600 s |
| Software Engineer, QA, DevOps | Codex, host default model | 900 s |
| All others | Codex, host default model | 600 s |

- **Creating agents:** off for everyone except the CEO. Paperclip ignores this setting in a CEO hire and refuses permission changes before approval, so turn it off yourself on the CEO's page after you approve the CEO.
- **Creating skills:** stored as off, but this Paperclip version still gives every approved agent its default `skills:create` access. Remove that access on the agent if you need a hard stop.
- **Connection:** every agent uses the default account of the person responsible for the run. Connect Claude and OpenAI once per company as a **personal** account ("Just me") and keep agent access on. A company-shared account is not used by this setting; select it on the agent instead. An agent approved before the account is connected stays paused without calling a model; connect the account, then choose **Retry now** on the agent.
- **Override:** an adapter other than Codex, or a model, chosen in the wizard's Agent setup applies to the whole team and replaces the adapter and model above.
- **Not set by the template:** the company run limit and the sign-ins.
- **Where to run the wizard:** on the Paperclip computer at `http://localhost:3100`, or over HTTPS. Over plain HTTP on a network address the wizard refuses to use your login ("Browser authorization requires HTTPS (or loopback HTTP)"). The rest of Paperclip works at either address; each address needs its own sign-in.

### Installing a new plugin version and updating the company
- Replacing the plugin files in place needs one Paperclip restart: npm packages carry a fixed file date, so Paperclip does not notice the new version before that.
- "Update existing company" writes new instruction files. Text you added to an agent's `AGENTS.md` by hand is not carried over; add it to the file in the review step before you apply the update.
- Each update also adds three unassigned setup tasks (Board Operations, Hiring Plan, Bootstrap). They start nothing; cancel them if you do not need them.

### After importing the Master Template
Native import keeps the Navigator's missing manager, timeout and heartbeat settings but **resets agent and skill creation permissions to on** (candidate finding A). After an import, open Agents > Studio Navigator > Permissions / Trust and switch off "Can create new agents" and "Can create/import skills". Imported agents arrive paused; nothing runs until you resume one.

### Independent review on Delivery
*Release delivery* creates four tasks with native blockers: Implementation (Software Engineer) → Code review (Code Reviewer) and QA verification (QA Engineer) → Delivery (CEO). Everything is read back first; if a blocker or the review stage is missing, nothing starts. If a release is interrupted, release the same request again: it completes the same tasks and creates no duplicates, also when the team changed or 0.9.5 started the release. To start over, cancel all delivery tasks of the request and release again. The Software Engineer, Code Reviewer, CEO and, when provisioned, the QA Engineer must be available.

Delivery has **one** native review stage, for the Code Reviewer. Paperclip's native Runner can record approval of the final stage only, so the second (QA) stage of Suite 0.9.4 and 0.9.5 left Delivery stuck. QA is now a task that blocks Delivery. The trade-off: an agent with edit rights could remove that blocker, so the final reviewer confirms who wrote the verdicts, and you can check it too. If the final reviewer rejects, the native Runner cannot send the task back; it reports a blocker and you decide.

A Delivery released by 0.9.5 or earlier is left as it is. If it is waiting on two review stages, close it yourself after checking the evidence, or cancel it and release again to get the new tasks.

## Skill budget per agent
Each assigned skill adds roughly 170 bytes to a launch argument the runner caps at 4096 bytes (PC-06 in the canonical platform findings register). The Suite therefore:
- keeps every agent at 12 skills or fewer (tested on the studio preset);
- installs **no fallback skills** while a primary owner is present: `studio-workflow` declares `"fallbackSkills": "primary-only"`. Effect on the studio preset: CEO 12 to 2 template skills (the platform adds its own), Engineer 14 to 9, Product Owner 4 to 1.
- trade-off: if a primary role's hire is still pending, nobody covers its capability until you approve it. Approve the specialists a request needs, or remove the flag from the module to restore the old safety-net behaviour (then re-check the budget).

## Delivery hand-off rules
Each delivery task carries its own rules. Implementation ends with a local commit and its hash. Code review and QA give `VERDICT: PASS` or `VERDICT: FAIL` and only their owner closes them. Delivery stays with the CEO, who counts only verdicts written by those agents and starts at most two rework rounds before asking you. No tasks for paused or unapproved agents; test evidence is labelled real browser or DOM simulation; when blocked, they comment once and report the task as blocked. These are agent instructions; the host enforces the blockers and the final review stage. In one demo the CEO broke an equivalent rule for a child issue, so verify assignees yourself before resuming agents.

## Operating procedure (carry into every project)
1. Everything stays paused except the one agent you need; confirm the status reads `paused`, not `pausing`.
2. Count runs yourself; the platform has no company-wide run cap.
3. A specialist whose manager is paused does not run: set Reports to > No manager while the CEO is paused.
4. An issue with a Recovery card needs your Retry/Reassign before its assignee is resumed.
5. Gates are yours; record them with a comment (the UI status menu cannot do this on its own).
6. Real-browser acceptance is yours (Claude in Chrome or a script run outside the agent sandbox); agents provide DOM-level tests only.

## What is not verified
Verified on isolated provider-free hosts: Navigator provisioning, skill counts, export and import, re-provisioning, and persistence of the Delivery review stage. Not verified: any real agent run, the review stage completing a real Delivery, and the skill policy under real work. That needs a separately authorized run and probe budget.
