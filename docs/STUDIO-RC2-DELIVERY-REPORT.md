# Company Wizard Suite 0.9.2-rc1 (Studio template 0.3.0): local release candidate report

Date 2026-11-28. Branch `feat_studio_suite_rc2`, built on the protected R1.1 baseline `b99da0b` (tag `studio-r1.1-v0.9.1-local`). Local only: nothing pushed, installed on the operational instance, or published.

## Scope (ownership rule)
Implemented: Suite-owned configuration and code only. Platform-owned findings are in [STUDIO-EXTERNAL-FINDINGS.md](STUDIO-EXTERNAL-FINDINGS.md) (report-only). Procedures: [STUDIO-OPERATIONS.md](STUDIO-OPERATIONS.md).

## What changed
| Item | Detail | Verified how |
|---|---|---|
| Studio Navigator role | `templates/roles/studio-navigator` (AGENTS, HEARTBEAT, SOUL, TOOLS, `role.meta.json`) in the studio preset; no manager, agent/skill creation off, 600 s timeout, no skills, no model/effort/provider pinned | offline tests; **host-verified** on an isolated instance (hired pending, settings as designed) |
| Role hire hints | `provisioning` block in `role.meta.json`, resolved by `resolveRoleProvisioning`, new hires only, invalid hints ignored | unit tests |
| Skill budget policy | `fallbackSkills: "primary-only"` on `studio-workflow`; studio preset: CEO 12 to 2 template skills, Engineer 14 to 9, PO 4 to 1; guard test caps every agent at 12 | assembly tests; host-verified skill counts (CEO 6 incl. platform skills, Engineer 9, max 9) |
| Delivery text | names the independent reviewer, states hand-off rules (instructions only) | unit tests |
| Re-provision with pending hires | frozen-config 409 is skipped with a warning instead of aborting the whole update (found on the isolated host) | unit test + **host re-run succeeded** |
| Portability test | no machine paths or credential-shaped strings in 317+ template files | vitest |
| Versions | plugin 0.9.2, studio template 0.3.0 | manifest/package match |

## Evidence
- Offline: typecheck clean; vitest **465/465 (37 files)**; logic **287/287**; production build OK.
- Isolated host (disposable loopback instance, empty HOME, no credentials, removed afterwards; script and result in `~/paperclip-releases/studio-rc2-v0.9.2-rc1/verification/`): native install of the packed 0.9.2 (status ready); studio preset provisioned: **13 agents all pending approval, 0 runs, 0 active routines, 0 assigned issues, no bypass flags, no connections**; Navigator settings as designed; native export preview: 13 agents, 37 skills, Navigator present, 0 machine paths, 0 secret-shaped strings; re-provision twice: identical agent fingerprint, one Navigator, 0 runs.
- Not done (needs authorization): any model-backed run or verification probe; Navigator provisioning on the operational instance; the Task Board and Studio R11 were not touched.

## Artifacts
`~/paperclip-releases/studio-rc2-v0.9.2-rc1/plugin/starlein-paperclip-plugin-company-wizard-0.9.2.tgz` with `SHA256SUMS`; verification folder above. The accepted 0.9.1 release and Master Template export are unchanged.

## Remaining Suite-owned gaps
1. Runtime validation of A/B/C workflows with real agents (needs a run budget and operator gates).
2. Reviewer independence is instruction-level; ownership question A1 is open (external findings doc).
3. No clean Master Template native export yet: it needs a fresh empty company from this candidate (provision, export, import, compare) when a probe-free window is authorized; the isolated preview above is the interim evidence.
4. A hand-made Navigator is not matched by "update existing company" (documented).
5. UI discoverability of the Navigator is limited to the role list and docs; no new UI was added by design.

## Rollback
Reinstall 0.9.1 from `~/paperclip-releases/studio-r1.1-v0.9.1/` (checksum recorded); `git switch feat_studio_rebuild` or tag `studio-r1.1-v0.9.1-local`. A new hire created from 0.9.2 is not removed by a downgrade.
