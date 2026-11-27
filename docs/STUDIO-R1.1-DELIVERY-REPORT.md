# Company Wizard Studio R1.1 — Delivery Report

Date: 2026-11-27 · Branch `feat_studio_rebuild` · Builds on [STUDIO-R1-DELIVERY-REPORT.md](STUDIO-R1-DELIVERY-REPORT.md) · Guide: [SUPERPOWERS.md](SUPERPOWERS.md)

## 1. Outcome

R1.1 ships as plugin **0.9.1** (studio template **0.2.1**). It restores four pinned Superpowers skills, adds a reviewed update mechanism, makes existing-company updates work again, and prevents duplicate companies after ambiguous timeouts. All R1 safeguards are preserved. It is **not installed** on the Personal Studio, and no provider, verification probe or real agent was used.

Host testing found two defects that offline tests had missed, both fixed (§4): existing-company updates failed with `409` before reaching agents, and an idle Studio did not guard against Paperclip verifying hires immediately.

## 2. Versions and checksums

| Item | Value |
|---|---|
| Plugin / template | 0.9.1 (package and manifest match, tested) / studio preset 0.2.1 |
| Superpowers | obra/superpowers **v7.0.2**, commit `22f0b463e7a5e579904dd6211a520321035526f7`, MIT; skills content identical to the previously vendored 7.0.1 |
| Package | `~/paperclip-releases/studio-r1.1-v0.9.1/plugin/starlein-paperclip-plugin-company-wizard-0.9.1.tgz` · SHA-256 `b1b2cd395d2907dcba60dc524089bac2125ac9cda5e26272f0c5adaca83f7605` · 328 files |
| Master Template export | `…/studio-r1.1-v0.9.1/export/studio-master-template-export.json` · SHA-256 `a89704460d2ab3e044cd29cd179709bd894487918dcad079e2dfcab185ff641f` · 566,734 bytes · 121 files, from company *R11 Master* provisioned by this exact package |
| Evidence | `…/studio-r1.1-v0.9.1/verification/` (scripts and JSON) |
| Rollback reference | 0.9.0 package `df9113ef…a5c9`, export, bundle and tag `studio-r1-v0.9.0-local` (`2b1324a`) — verified unchanged |
| Commits | `a003558` Superpowers, script, reconcile · `2a51d60` re-runnable update and approval preflight · `2c6801e` docs · plus this report |
| Recovery | tag `studio-r1.1-v0.9.1-local` and bundle in `~/paperclip-recovery/studio-rebuild-r1.1-20261127/` (`RECOVERY.txt` has target and checksum) |

## 3. Status

| State | Items |
|---|---|
| **Implemented** | Superpowers module, pinned assets, loader, support-file sync; `scripts/vendor-superpowers.mjs`; operator-customized-skill protection; reconcile-before-create; `writeIssueDocument`; hire-approval preflight; ambiguous-timeout guidance in the UI |
| **Tested** | typecheck clean · vitest **462/462** (36 files) · logic **275/275** · production build · `vendor-superpowers verify` · 0.9.1 packed manifest and assets inspected. The default 5 s timeout was exceeded by slow assembly tests under heavy machine load, so the run used `--testTimeout=90000`. |
| **Host-verified** (stock 2026.1106.0, isolated, provider-free) | see §5 |
| **Operational** | none |
| **Restricted** | agents' ability to bypass gates (unchanged R1 limit); script update path available only from the source repo |
| **Deferred** | Personal Studio install; browser smoke; extra Superpowers skills; hire-approval preflight for non-idle presets |
| **Blocked** (outside authority) | native provider sign-in; DG10; real workflows |

## 4. Material decisions and corrections

- **Version:** Superpowers v7.0.2 chosen: it is the latest release, and its four skills are byte-identical to the 7.0.1 copy used before; only provenance gains the commit. Vendored, not linked: Paperclip refuses unpinned GitHub skills, linked skills are read-only, and a package must be reproducible offline.
- **Role mapping preserved** from the historical module (engineer / QA / DevOps / code reviewer / security engineer); no planning, subagent, worktree, review-request or release skills.
- **Update script:** release tag or full commit only; rejects symlinks, hidden paths, unsupported types, unexpected scripts or executable bits, unapproved skill references (`writing-skills` is an explicitly reviewed informational reference), non-MIT or changed license, bad frontmatter; flags orchestration and execution phrases for human review; writes only with `--accept`; `verify` re-checks hashes; rollback is `git checkout`.
- **Update semantics:** content of Wizard-managed skills updates in place (support files first); assignments are add-only; a skill without the Wizard marker is operator-owned and kept with a warning.
- **Fix 1 (host-found):** document writes now handle `baseRevisionId`; previously every update of an existing company failed on `decision-log` before touching agents.
- **Fix 2 (host-found risk):** an idle Studio refuses a company without board approval, since Paperclip would verify each hire with a model call; an existing company is refused before any write, a new one is kept unpopulated with guidance.
- **Duplicate prevention:** a new company is not created when one with the same name exists, or when that cannot be checked.

## 5. Host verification (stock Paperclip 2026.1106.0, loopback, empty `HOME`)

- **Ambiguous timeout:** a real 30 s RPC timeout occurred on first provisioning; reconciliation found one company; the blind retry was refused with guidance; no duplicate.
- **Preflight:** refused with no change (fingerprint diff 0).
- **Upgrade of a 0.9.0-era company:** skills assigned add-only (engineer +4, QA +2, DevOps +2 of 3, code-reviewer +1, security-engineer +1; the process-adapter agent reported "does not implement skill sync yet"); runs 22 → 22; model, adapter, runtime, permissions, metadata and title unchanged; lifecycle state unchanged.
- **Idempotent re-run:** assignments and skills unchanged. Instruction file/root paths are repointed to the regenerated directory on every run (existing Wizard behavior; my in-process harness used a new directory each time) and the host bumps its lifecycle version.
- **Changed skill:** changed upstream text and a support file reached agents' effective on-disk content with unpinned references; the operator-customized skill stayed untouched with a warning; assignments unchanged.
- **Rollback:** re-syncing the production package restored three skills' text and the support file exactly; no duplicates (skill ids stable); the customized skill remained.
- **Final artifact:** governed company (12 pending hires), 61 skills, no bypass flags, heartbeat off, routine paused/unassigned, 0 runs.
- **Export/import:** 121 files, no secrets or local paths; imported company has the four skills with identical support files and role assignments; wizard marker survives; 0 runs. Native import adds Paperclip frontmatter to `SKILL.md` and did not preserve the executable bit of `find-polluter.sh`.

Limits: zero provider calls is shown for a credential-free sandbox only, not for a connected environment; native agent verification advances on its own, so lifecycle drift cannot be attributed to a sync (the natively `ready` agents did not change). One slip during testing: I started a second throwaway server against the same data directory; it was stopped and cleaned up, but its startup recovery briefly spawned native verification runner processes (credential-free). Everything ran on my disposable instance; the Personal Studio was not touched.

## 6. Remaining risks

- Pinned-reference agents will not see updated skill text (unpinned is the default; not exercised with pins).
- Existing companies on the Personal Studio already hold the old Superpowers skills from the earlier implementation; if their text lacks the Wizard marker they will be kept as operator-owned.
- The first update of a real company can exceed the 30 s limit and show a timeout while completing.
- The new company flow needs a manual settings step on hosts where companies default to no board approval.
- Agents can still bypass gates outside the Studio's release path (R1 limit).

## 7. Rollback

Skill version: `git checkout -- templates/external-skills`, `node scripts/vendor-superpowers.mjs verify`, rebuild. Package: reinstall 0.9.0 (`df9113ef…`) and re-run *Update existing company*; assignments added by 0.9.1 are not removed automatically (remove natively or restore the backup). Whole release: recovery bundle and tag above.

## 8. Smallest remaining operational acceptance work package

Each step needs its own authorization:
1. Confirm the plugin's `paperclipUrl` targets the Personal Studio at **http://127.0.0.1:3280** (the default is `localhost:3100`), and that PER requires board approval for new agents.
2. Native database backup and company export; keep the 0.8.5 tarball for rollback.
3. Install 0.9.1 with the native upgrade, restart, health check, one browser smoke of the wizard and the request form.
4. Run *Update existing company* on PER with the `studio` preset; check assignments, instruction paths, run and probe counts; check old Superpowers skills' marker handling.
5. Resolve native provider sign-in (OP-5); then a separately authorized DG10 pilot with named agent, caps and rollback.
