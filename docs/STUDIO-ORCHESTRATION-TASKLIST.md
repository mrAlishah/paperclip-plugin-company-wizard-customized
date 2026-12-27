# Studio Orchestration — Resumable Tasklist

Status: **approved by the operator on 2026-12-27 (gate G0: phases 0 to 2). Approach B.**
Date: 2026-12-27 · Baseline: Suite 0.9.5, `feat_studio_suite_rc2` at `3f79d95` · Target: Suite 0.9.6

Any agent (Claude Code, Codex, another tool) or a person can continue this work from this file, Git and a shell. It needs no chat history and no tool-specific feature.

## 1. State

Update this block at every checkpoint.

| Field | Value |
|---|---|
| Next task | T31 |
| Waiting for | The operator: approve the Studio company update (second half of T31) |
| Working branch and worktree | `feat_studio_orchestration` in `../studio-orchestration` |
| Last checkpoint commit | See `git log -1` |
| Task in progress, and by whom | T31, Claude Code. Done: 0.9.6 installed on R11. Open: company update |
| Exact next step | T31: update the Studio company, keeping the operator's Personal-SoT section of the CEO and the Navigator with `fileOverrides` |

## 2. How to resume

1. Read `AGENTS.md`, then this file from the top.
2. Run `git status --short` and `git log --oneline -5` in the worktree named above. If Git or a test disagrees with this file, trust Git and the test, and correct this file.
3. If a task is `doing`, read its diff and run its check. If the check passes, close the task. If it fails, continue from "Exact next step". Never discard changes you did not make.
4. Otherwise take the first `todo` task whose dependencies are all `done`. Set it to `doing` with your name. Only one task is `doing` at a time.
5. For a behavior change, write the failing test first, then the smallest fix, then run the check.
6. Record the evidence (command and result) in section 7 and update section 1. Commit code and this file together, one commit per task.
7. Stop at every gate in section 5. A gate opens only on the operator's own words.

Status values: `todo`, `doing`, `blocked` (say on what), `done` (evidence recorded), `dropped` (say why).

## 3. What the evidence shows

Read from a database backup and run logs of Studio R11 and from Paperclip source. No agent was run.

| # | Finding | Evidence | Consequence |
|---|---|---|---|
| F1 | A Delivery with two native review stages cannot finish by itself. A native reviewer can record approval of the **final** stage only. | `STUA-40`: Code Reviewer approved stage 1 of 2 and got `409 native_run_status_reported_by_finish`. The rule is in the Core that R11 ran (`9c1fd24642`, `server/src/routes/issues.ts:15426-15432`) and in upstream master on 2026-12-27. | Use one native stage (T11) |
| F2 | The deliveries closed by the reviewer's own approval had one stage. | `STUA-15`, `STUA-28`: one stage, approved by Code Reviewer. The second stage arrived in 0.9.4. | The closure record's "identical to the working design" is wrong |
| F3 | A native reviewer cannot request changes on any stage. | Upstream issue 22494 is open; its fix, PR 22556, was closed without merging. | Rework must happen in tasks, before the stage (T12, T13) |
| F4 | The reviewer's first call failed for a separate reason: it sent `expectedStatusVersion`. | Response: `422 expectedStatusVersion requires a status-only backlog-to-todo promotion` | Give the exact call (T13) |
| F5 | Delivery did not stay with the CEO. Runs on it went CEO, CTO, Software Engineer. | `STUA-40` runs 21:42 to 21:51 UTC | Do not start the coordinator early (T12) |
| F6 | The implementer closed the independent review and QA tasks. Both verdicts were already PASS and written by their owners. | Software Engineer set `STUA-43` and `STUA-44` to `done` at 21:51:21 UTC | Only the owner closes a verdict task (T13) |
| F7 | Task dependencies worked. QA started 9 seconds after implementation ended. The Engineer run that overlapped QA was on Delivery. | Run times of `STUA-40`, `STUA-42`, `STUA-43` | CW-04 is an ownership problem, not a sequencing problem |
| F8 | A release interrupted after the issue is created can never be resumed. | `src/logic/studio-request-run.js:246`; reproduced with a fake client | T10 |
| F9 | Agents flatten to two levels: tasks they create under Delivery land beside it, under the Request. | 13 `parentAdjusted` events in Studio | Coordinate with blockers, not with parent and child |
| F10 | The Core that R11 ran has no host-enforced run cap. v2026.1221.0 has one (`attempted_runs`). | `packages/shared/src/constants.ts` in both versions | T30, T32 |

## 4. Design

### Approaches

| | A. Better text only | B. Wizard writes the task graph (recommended) | C. Own orchestrator |
|---|---|---|---|
| How | Keep the CEO building the tasks; fix stage and wording | On release, the Wizard creates the mandatory tasks and native blockers. Paperclip runs them. | A plugin service or external engine drives agents |
| Gain | Smallest change | Same order every time; fewer coordinator runs; safe to repeat | Full control |
| Cost | Ownership can drift again (F5, F6) | About three more issues to create and verify | Second scheduler and state store; repeats what Paperclip already does |
| Verdict | Included in B | **Choose** | Rejected; the project rules forbid it |

### Delivery flow

```text
Request
├─ Discovery ─ [Gate 1] ─ Gate 2 (operator approves)
└─ on "Release delivery" the Wizard creates:
   Implementation (Engineer, ends with a commit)
     ├─> Code review (Code Reviewer: PASS or FAIL)
     └─> QA          (QA Engineer: PASS or FAIL)
           └─> Delivery (CEO, woken only when both are done)
                 ├─ any FAIL: new fix + review tasks, at most 2 rounds, then ask the operator
                 └─ all PASS and commit present: finish ─> one native stage (Code Reviewer) ─> done
```

### Who keeps what

| Need | While developing the Suite | While the Studio runs |
|---|---|---|
| Task list and order | This file | Paperclip issues and blockers |
| Current state | Section 1 and Git | Issue status and execution state |
| Hand-over between sessions | "Exact next step" | Native Continuation Summary and issue documents |
| Waking the next worker | The operator or agent reading this file | Native blocker wake |
| Independent check | T22 | Review and QA tasks, then the final native stage |
| Stalled work | Section 2, step 3 | Native recovery and watchdog |
| Spending limit | Gates | `attempted_runs` budget |

### Trade-off to accept

QA loses its native stage and becomes a task that blocks Delivery. Paperclip still holds Delivery until QA is done, but an agent with edit rights could remove a blocker. The final reviewer therefore checks that the QA verdict was written by the QA Engineer. Restore the QA stage when upstream lets native reviewers decide every stage.

### Out of scope

Changes to Paperclip Core, a new scheduler or state store, automatic gate approval, a live progress view, an idea pipeline, and parallel implementers.

## 5. Gates

| Gate | Opens | Allows | Does not allow |
|---|---|---|---|
| G0 | Before T00 | New worktree and branch; code, tests and docs in it; local commits; provider-free checks | Push, install, model runs, changes to R11 |
| G1 | Before T30 | R11 backup, Core upgrade, installing 0.9.6 | Model runs |
| G2 | Before T33 | The stated number of model runs, with the native cap active | Anything above the cap |
| G3 | Before T42 | Each of push, merge and SoT update, named separately | Any one not named |

## 6. Tasks

Paths are relative to the repository root. "Logic" means `node --test src/logic/studio-request-run.test.js src/logic/studio-request.test.js src/logic/studio-suite.test.js`.

### Phase 0: Prepare

| ID | Status | Depends on | Work | Done when |
|---|---|---|---|---|
| T00 | done | G0 | Create the worktree from `3f79d95`, copy this file into it, install from the lockfile, record the baseline | `pnpm typecheck` exits 0; `pnpm test` 474 pass; `pnpm test:logic` 311 pass |

### Phase 1: Let Delivery finish

| ID | Status | Depends on | Work | Done when |
|---|---|---|---|---|
| T10 | done | T00 | Make release resumable. If Delivery exists, verify it and complete the missing steps instead of returning early (`studio-request-run.js:246`). | A new test interrupts release after each create or assign call; a retry ends in one complete, assigned Delivery with no duplicates. Logic passes. |
| T11 | done | T00 | One native stage: Code Reviewer. Update `independentReviewPolicy`, its type file, the release checks, `studio-workflow.md`, the authority matrix, and the tests that expect two. | The built policy has exactly one stage; no text claims two host-enforced stages. Logic passes. |
| T12 | done | T10, T11 | On release, create Implementation, Code review, QA and Delivery with markers and native blockers. Assign Implementation last. Reuse the create, verify, assign pattern of `runStudioRequest`. Without a QA role, omit QA. | Tests cover order, blockers, retry, missing QA role, and that the CEO is not woken first. Logic passes. |
| T13 | done | T12 | Rewrite the task texts (CW-02, CW-03). Implementation: commit locally and give the hash; push only if a remote exists. Review and QA: verdict first, and only the owner closes the task. Delivery: stays with the CEO; rework limit of 2. Final reviewer: check who wrote the verdicts, then `PATCH /api/issues/{id}` with only `status: "done"` and `comment`, then `paperclip_finish`. | Tests assert each rule, and that no text mentions `expectedStatusVersion` as a field to send. Logic passes. |
| T14 | done | T00 | Tell native agents to report with `paperclip_finish` or `paperclip_block`, never by changing their own status. Add one paragraph in one place in `assemble.js` (the skill contract at line 713, or the generated `AGENTS.md` section near line 847); do not edit every role file. Fix the "must be pushed" rule in `github-repo` for repositories without a remote. | Every agent in an assembled Studio receives the paragraph; agents on other adapters keep the PATCH path. `pnpm test:logic` and `pnpm test` pass. |
| T15 | done | T00 | Warn only about roles that the chosen workflow and depth need (CW-01, `studio-request.js`). | A Lean request with an unneeded paused role shows no warning; a needed one still does. Logic passes. |
| T16 | done | T12 | Remove the contradiction in `studio-request-triage.md` about editing `blockedByIssueIds` (CW-04). | One rule remains: agents never change blockers the Wizard created; the CEO may add rework tasks. Template tests pass. |
| T17 | done | T00 | Remove the unsafe `http://localhost:3100` fallback (`worker.ts:698`, `worker.ts:3703`, `StepDone.tsx:428`). Compare `mydevelop` commit `3b6a263` first. | With no configured URL the Wizard stops with a clear message and contacts nothing. `pnpm test` passes. |
| T18 | done | T00 | Check whether native agents can open the shared docs (`../../docs/...`). Fix only if they cannot; `mydevelop` commit `5cf04e7` is one option. | Evidence recorded either way; if fixed, every doc link in an assembled Studio resolves. |

T14, T15, T17 and T18 do not depend on each other. Do them in any order, one at a time.

### Phase 2: Prove it without models

| ID | Status | Depends on | Work | Done when |
|---|---|---|---|---|
| T20 | done | T10 to T18 | Full checks, production build, package, inspect the packed manifest | Typecheck, both test suites and the build pass; package version is 0.9.6 |
| T21 | done | T20 | Real-host test on a disposable instance with no provider, on Core v2026.1221.0: request, Gate 2, release, forced interruption, retry | One graph with correct blockers and one stage; zero model runs; the instance is removed afterwards |
| T22 | done | T21 | Independent review of the full diff by an agent or person who did not write it | No open high-severity finding |
| T23 | done | T22, operator OK | Refuse plugin actions called by an agent. Shown on the test host: an agent key gets 403 from `/api/companies`, but 200 from the plugin actions `list-companies` and `approve-pending-hires`, which run with operator rights. Older than 0.9.6. | An agent key is refused by every board action; the wizard still works for the operator |

T21 cannot prove F1 is solved, because the stage rule applies to native model runs only. T33 proves that.

### Phase 3: Prove it with real agents

| ID | Status | Depends on | Work | Done when |
|---|---|---|---|---|
| T30 | done | T23, G1 | Back up R11 and rehearse the restore; upgrade Core to the v2026.1221.0 release | Studio starts, existing data is intact, no agent starts by itself |
| T31 | doing | T30 | Install 0.9.6 and update the Studio company | Installed package matches the release checksum; agent settings unchanged; the hand-written Personal-SoT section is kept |
| T32 | todo | T31 | Set a company-wide `attempted_runs` hard stop | The cap is active and read back before any run |
| T33 | todo | T32, G2 | One small fix on a fresh test repository. Proposed cap: 12 runs (the last exercise used 18) | Delivery reaches `done` with no operator action after release; one commit; review and QA closed by their owners. Plant one defect, so that one verdict is FAIL and the rework round runs |
| T34 | todo | T33 | A second small fix with a planted defect, plus one server restart during implementation. Proposed cap: 14 runs | The review fails first, rework follows, work resumes after the restart, no duplicate tasks |

If T33 fails, record the cause, stop, and return to Phase 1. Do not raise the cap to push it through.

### Phase 4: Release

| ID | Status | Depends on | Work | Done when |
|---|---|---|---|---|
| T40 | todo | T33, T34 | Update `myCHANGELOG.md`, operations and compatibility docs (from T22: the "everything stays paused" and "no run cap" steps in `STUDIO-OPERATIONS.md`, where credentials go in the README, and `PAPERCLIP_PUBLIC_URL`, which Core does not pass to plugins); package, checksums, Git bundle | A clean restore from the bundle passes T20 |
| T41 | todo | T40 | Write the proposed SoT correction: the cause of `STUA-40` (F1, F4), and CW-04 (F7) | Patch ready for the operator; nothing written to SoT |
| T42 | todo | T41, G3 | Push, merge and SoT update, only those approved | The remote contains the approved commits |

## 7. Evidence log

Add one line per finished task: date, task, agent, commit, command, result.

| Date | Task | Agent | Commit | Check and result |
|---|---|---|---|---|
| 2026-12-27 | Planning | Claude Code | None | Baseline `3f79d95`: typecheck 0; vitest 474 pass; logic 311 pass; findings F1 to F10 |
| 2026-12-27 | T00 | Claude Code | This commit | `pnpm typecheck` 0; `pnpm test` 38 files, 474 pass; `pnpm test:logic` 311 pass |
| 2026-12-27 | T10 | Claude Code | `git log --grep=T10` | Four interruption tests; two failed before the fix. Logic: 50 pass |
| 2026-12-27 | T11 | Claude Code | `git log --grep=T11` | Three tests failed before the change. Logic: 50 pass |
| 2026-12-27 | T12 | Claude Code | `git log --grep=T12` | 17 new tests failed first (order, blockers, interruption at every step, missing QA or Engineer). Logic: 70 pass |
| 2026-12-27 | T13 | Claude Code | `git log --grep=T13` | 5 of 6 new text tests failed first. Logic: 72 pass |
| 2026-12-27 | T16 | Claude Code | `git log --grep=T16` | Consistency test failed first. Logic: 73 pass; template and Studio specs: 281 pass |
| 2026-12-27 | T14 | Claude Code | `git log --grep=T14` | Two tests failed first. `pnpm test:logic` 340 pass; `pnpm test` 474 pass |
| 2026-12-27 | T15 | Claude Code | `git log --grep=T15` | Three tests failed first. Logic: 80 pass |
| 2026-12-27 | T17 | Claude Code | `git log --grep=T17` | Cherry-picked `3b6a263` with its tests; one import conflict. typecheck 0; logic 348 pass; vitest 482 pass |
| 2026-12-27 | T18 | Claude Code | `git log --grep=T18` | R11 run logs: `../../docs` reads failed with `No such file or directory` (sampled runs b73b51fe, f851126a, 20b57a2a, bfbe0c52); the Runner bundle holds only the agent's own directory. Cherry-picked `5cf04e7` with its tests, adapted to this branch. logic 348 pass; vitest 490 pass |
| 2026-12-27 | T20 | Claude Code | `git log --grep=T20` | typecheck 0; logic 348 pass; vitest 490 pass; production build and pack exit 0; package 0.9.6 with 333 files, manifest 0.9.6, no 3100 URL in the worker bundle, sha256 a85563ff1f10. Ruling: the changelog entry is in `myCHANGELOG.md` (SoT rule), not `CHANGELOG.md` |
| 2026-12-27 | T21 | Claude Code | `git log --grep=T21` | Core v2026.1221.0 from npm, isolated HOME, no provider CLI, package 0.9.6 installed. Connection cut before every issue write (request 6 attempts, release 8) and after every issue write (11 and 9): one graph each, no duplicates, correct blockers, one stage. Scripted agents: Implementation, then Review and QA together, then Delivery, then the Code Reviewer's approval. No URL gives an error; the form works from the UI's own address. All agents on the `process` adapter, 0 tokens, 0 cents. Host stopped. Ruling: its files are deleted after T22, in case a review fix needs a retest |
| 2026-12-27 | T22 | Claude Code | `git log --grep=T22` | Fresh reviewer: 0 critical, 5 important, 10 minor. All 5 fixed, each with a test that failed first; minor 2, 3 and 4 raised and fixed with them (same rework path). typecheck 0; logic 355 pass; vitest 490 pass. Rebuilt package retested on Core v2026.1221.0: leftover 0.9.5 Delivery, cancelled tasks and hand-assigned Implementation all end in one graph; 0 tokens. Test host stopped and deleted. Ruling: no second review of the fixes; tests and the host cover them. Minor (deferred): Core can return an agent's open task with the same title and parent, so check the marker; the URL error has no hint for `*.localhost` or mapped ports; a paused Engineer is reported only at release; `IssueKey` type and a JSDoc example are stale; `LEGACY_SHARED_DOCS_INTRO` is unused here |
| 2026-12-27 | T23 | Claude Code | `git log --grep=T23` | One guard around every action registration; the test goes over all registered actions and failed first. typecheck 0; logic 355 pass; vitest 491 pass. Disposable host, Core v2026.1221.0, rebuilt package (sha256 5a5e1def23b4): an agent key was refused by all 18 actions on both routes, the operator's calls worked. Host deleted. Limit: on a `local_trusted` instance, such as R11, Core treats a local request without a key as the operator; the plugin cannot change that |
| 2026-12-27 | T30 | Claude Code | `git log --grep=T30` | Cold copy of R11 and of the agent instruction folders in `~/paperclip-recovery/studio-r11-pre-core-2026.1221.0-20261227` (56,349 files, checksums equal, ROLLBACK.md). Rehearsed on sealed copies (no internet, no writes to real files): the copy on the old Core `9c1fd24642` and on v2026.1221.0 gave the same 26 agents, tasks and 116 runs. Then R11: Core v2026.1221.0 from npm, pinned in `core/2026.1221.0`, 22 migrations, data unchanged, 0 new runs, nothing queued. Ruling: the start script no longer uses the shared source checkout, because that checkout had moved to another commit. Report-only, Core: the check for agent processes does not work on this macOS (`netstat` prints `pid`, Core looks for `process:pid`), so an agent process without a key counts as the operator; the Navigator is still stuck in `pausing` (`native_stop_unproven`), as before the upgrade |
| 2026-12-27 | T31 (part) | Claude Code | `git log --grep=T31` | 0.9.6 on R11: installed files equal the package (sha256 5a5e1def23b4, kept in `~/paperclip-releases/studio-0.9.6`), one restart needed, wizard page opens, connection check ok. Company update rehearsed twice on a sealed copy: 13 agents updated, no new agent, settings identical, every linked document exists, 0 runs. It adds 3 unassigned setup tasks each time and drops hand-written text from `AGENTS.md` unless it is passed in `fileOverrides`; the only such text is "Personal-SoT Integration" in the CEO and the Navigator |
