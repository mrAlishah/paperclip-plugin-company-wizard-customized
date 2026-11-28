# Company Wizard Suite 0.9.2-rc1 (Studio template 0.3.0): local release candidate report

Branch `feat_studio_suite_rc2`, built on the protected R1.1 baseline `b99da0b` (tag `studio-r1.1-v0.9.1-local`). Local only: nothing pushed, installed on an operational instance, or published. Ownership rule applied: Suite-owned work only; platform findings are referenced in [STUDIO-EXTERNAL-FINDINGS.md](STUDIO-EXTERNAL-FINDINGS.md) and tracked in the canonical SoT register. Procedures: [STUDIO-OPERATIONS.md](STUDIO-OPERATIONS.md).

## What the candidate contains
| Item | Detail | Verification |
|---|---|---|
| Studio Navigator role | optional, in the studio preset; no manager, agent/skill creation off, 600 s timeout, no skills, no provider/model/effort pinned | offline; fake host; isolated host |
| Navigator identity | reuse by `templateRole` marker; unmarked look-alike or ambiguous matches are skipped with a warning (no duplicate, nothing edited); explicit adoption via `adoptAgents` preserves identity, model, effort, connection | 10 unit tests + 8 worker-level fake-host scenarios (fresh, repeated, managed, manual, adoption, ambiguous, unrelated) |
| Native review stage | Delivery carries a `review` stage whose only participant is the Code Reviewer; read back before anything starts | unit tests; isolated host persisted the stage and matched the reviewer. Covers Delivery completion only |
| Skill budget | `fallbackSkills: primary-only` on `studio-workflow`; every agent <= 12 skills; only fallbacks removed, Superpowers and core engineering assignments intact | assembly tests incl. a before/after diff test |
| Re-provisioning | frozen pending-hire configuration is skipped with a warning | unit test; isolated host (twice, identical fingerprint) |
| Portability | no machine paths or credential-shaped strings in templates | vitest; export scan |

## Evidence
- Offline: typecheck clean; vitest 473/473 (38 files); logic 301/301; production build OK.
- Isolated hosts (disposable, loopback, empty HOME, no credentials, removed): instance A installed the packed artifact natively, provisioned the studio preset into a company with board approval on (13 agents pending approval, 0 runs, 0 routines active, 0 assigned issues, 0 connections, 0 verification events), exported natively (101 files, 13 agents incl. Navigator, 37 skills, no local paths, no secret-shaped strings, only the 3 scaffolding issues), and re-provisioned twice unchanged. Fresh empty instance B imported the export: 13 agents **paused**, same roles and skill counts, same governance fingerprint (manager, timeout, heartbeat, concurrency, no bypass, no connection), 0 runs, 0 verification events, no leaked source paths, no demo or run content.
- Gap found and recorded (not repairable by the Suite): imported agents lose their permissions (Navigator: creation back on). Candidate finding A; operator step documented.
- Not done (needs authorization): any real agent run or probe; install on Studio R11; real-agent workflow validation.

## Artifacts
`~/paperclip-releases/studio-rc2-v0.9.2-rc1/`: `plugin/starlein-paperclip-plugin-company-wizard-0.9.2.tgz` + `SHA256SUMS`; `export/studio-master-template-export.json` + `SHA256SUMS`; `verification/` (host.sh, stage1.mjs, stage2.mjs, results). The accepted 0.9.1 release and Master Template export are unchanged.

## Remaining Suite-owned work
1. Real-agent validation of workflows A, B and C (run and probe budget plus operator gates).
2. Decide the child-issue review enforcement ownership question.
3. Install decision: upgrade Studio R11 (backup first) or provision a clean company from this candidate.

## Rollback
Reinstall 0.9.1 from `~/paperclip-releases/studio-r1.1-v0.9.1/`; `git switch feat_studio_rebuild` or tag `studio-r1.1-v0.9.1-local`. Hires created from 0.9.2 are not removed by a downgrade.
