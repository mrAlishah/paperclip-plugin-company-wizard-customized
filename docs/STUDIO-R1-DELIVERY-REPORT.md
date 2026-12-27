# Company Wizard Studio R1 — Delivery Report

Date: 2026-11-27 · Branch `feat_studio_rebuild` (worktree `studio-rebuild`) · Scope `personal/projects/paperclip_ai`
Spec: [STUDIO-PRODUCT-SPEC.md](STUDIO-PRODUCT-SPEC.md) · Architecture: [STUDIO-ARCHITECTURE.md](STUDIO-ARCHITECTURE.md) · Plan: [STUDIO-IMPLEMENTATION-PLAN.md](STUDIO-IMPLEMENTATION-PLAN.md) · Review: [STUDIO-PLAN-REVIEW.md](STUDIO-PLAN-REVIEW.md)

## 1. Outcome

Studio R1 is implemented, tested, packaged, and host-verified on an isolated, provider-free instance of the exact Paperclip version. It is **not installed** on the Personal Studio and has **no provider, agent or workflow acceptance**. All seven review findings were verified against source and corrected. Host testing also found that Paperclip does not stop agents from editing blockers or gate policies; the design was changed so Delivery is created only after a verified operator approval, and that limit is documented rather than claimed away.

Acceptance levels: **Wizard Ready** yes · **Template Ready** yes (stock `2026.1106.0`, isolated) · **Installation Ready** no · **Provider / Agent / Workflow Ready** no (outside authority).

## 2. Status by state

| State | Items |
|---|---|
| **Implemented** | `studio` preset 0.2.0; `market-researcher` role; `studio-workflow` module with a portable CEO skill; idle provisioning with explicit handoff; preserved agent settings; secure (no-bypass) hire defaults for Studio; request intake (`studio-create-request`); Delivery release (`studio-release-delivery`); Studio context action; request form and release panel; version alignment; macOS download-check fix |
| **Tested** (offline) | typecheck clean · vitest **434/434** (32 files) · logic **263/263** · `pnpm build:prod` · `git diff --check` clean. Baseline was 4 failed / 404 passed (one macOS symlink bug, fixed). The default 5 s per-test timeout was exceeded by 3–4 slow assembly tests while the machine was under heavy unrelated load (load average 12–17); the run above used `--testTimeout=90000`. |
| **Host-verified** (stock `2026.1106.0`, isolated, provider-free) | idle provisioning (fresh, reused, governed-approval); request tree, policies and release order; operator approval recorded by the runtime; Delivery release, refusal and tamper refusal; project binding; native export/import fidelity; portable CEO skill in the imported company; zero provider calls |
| **Operational** | none (no provider, no persistent authentication, no real agent) |
| **Restricted** | delegated/automatic gate modes; `build` use beyond approved discovery/prototype or an isolated repository until stronger host enforcement exists; permission-bypass flags removed for Studio hires only |
| **Deferred** | installation on the Personal Studio; browser verification of the UI; Navigator, Workflow Explorer, remediation; E2 (merge/deploy) tests; authority matrix approval |
| **Blocked** (outside authority) | native provider sign-in on the dedicated instance; DG10; real workflows |

## 3. Review findings

All seven were confirmed against source and resolved (details in the plan, §4):

1. **Idle provisioning** — host-verified that nothing is assigned, no timer or wake exists, and the required *Release readiness check* routine exists paused and unassigned in both ungoverned and governed (12 pending approvals) runs.
2. **Premature start / duplicates** — everything is created unassigned and verified by read-back; Discovery is released last; the same `requestKey` resumes (tested including a lost response and host re-submission).
3. **Gate and review claims** — human gates only; Delivery created after verified operator approval; Code Reviewer required for build; limits below.
4. **Form wiring** — onboarding entry, shell registration and history restore, board-action list, Studio-only target check, project binding (host-verified), mismatched target refused. **Not driven in a browser.**
5. **Export** — complete selection, comparison done; one gap found and mitigated (company docs are not exported).
6. **Versions and tests** — package and manifest both 0.9.0 with a test; packed manifest inspected; obsolete assertions replaced.
7. **Authorization** — all validation was provider-free; no probes, inference, existing-instance change or real agent.

## 4. Host evidence summary

Instance: stock `paperclipai@2026.1106.0` (commit `d69631b`) under `~/paperclip-validation/studio-r1-20261127`, loopback port 3100, empty `HOME`, minimal `PATH`, `local_trusted`. Agents were made ready with Paperclip's native provider-free `process` adapter. The instance is stopped at the end of the session.

- **Idle:** 12 agents `paused/verifying`, heartbeat off, no bypass flags, routine paused and unassigned, 3 issues unassigned, 0 runs.
- **Governed:** 12 `hire_agent` approvals pending; start and intake refused cleanly; 0 runs.
- **Tree:** Request, Discovery, Gate 1, Prototype, Gate 2 with correct parents, blockers, operator approval stages and no Delivery. Only the Discovery assignee ran.
- **Approval:** an agent marking Gate 1 done moved it to `in_review`; the operator's approval recorded `completed/approved`; Delivery release was refused before approval and while Gate 2 was pending, succeeded after, and was idempotent.
- **Agent probes (live run id):** an agent **could** clear Delivery blockers, remove Gate 2's approval policy, close the gate and create unblocked sibling issues. After such tampering the release path refused and created nothing. (An earlier probe set without a run id was inconclusive and is superseded.)
- **Export/import:** 108 files; no local paths or secrets; 12 roles, identical reporting lines, 57 vs 57 skills, the routine and its trigger preserved (paused, unassigned), imported agents paused with 0 runs; imported CEO skill contains the process rules. Gap: company docs are not exported.
- **Observation:** plugin action RPCs time out at 30 s; provisioning 12 agents exceeded that on the loaded machine but completed server-side.

## 5. Material decisions and deviations

- Delivery is created after approval instead of being pre-created and blocked (host evidence showed blockers are agent-editable).
- Delegated/automatic modes are restricted rather than implemented.
- Studio hires omit permission-bypass flags; other presets are unchanged.
- The `updateExistingAgents` option and its checkbox were removed; two baseline tests that required the old behavior were replaced.
- Module-level issues are not queued for idle presets.
- Process rules are in the CEO skill because company docs are not portable; specialists in an imported company get them through CEO-authored issues, not skills.
- Deviation from the first plan: the independent-review findings changed intake (unassigned creation, resumability) and added the release step and the macOS fix.

## 6. Remaining risks

- Agents can bypass gates outside the Studio's release path (blockers, policies, new issues); the Studio process is guidance there.
- Not exercised on the dedicated Personal Studio build (`2026.1106.0+2601.git.278660149c`, plugin 0.8.5, observed read-only).
- UI untested in a browser; single-user `local_trusted` only (no multi-user auth).
- Imported routines have no owner until the operator assigns one.
- Real-provider hiring probes, verification lifecycle with real accounts and operational cost are unmeasured.
- Two validation companies named *Studio Master Final* exist in the throwaway instance (the 30 s timeout hid the first completion).

## 7. Artifacts

| Artifact | Path / reference |
|---|---|
| Production package | `~/paperclip-releases/studio-r1-v0.9.0/plugin/starlein-paperclip-plugin-company-wizard-0.9.0.tgz` |
| Package SHA-256 | `df9113efe46df24244697f945cd108372743605979906d6f5f31dbc9f152a5c9` (also in `SHA256SUMS`) |
| Host-validated package | SHA-256 `2884953a7f592352ccaa63c12426674df3086653714e7664eb28ad9ebc19e8e5`; differs from the final package only in `README.md` and `docs/PAPERCLIP-COMPATIBILITY.md` (`dist/` and `templates/` byte-identical). The final package was smoke-tested on the host (upgrade, Studio context). |
| Master Template native export | `~/paperclip-releases/studio-r1-v0.9.0/export/studio-master-template-export.json` · SHA-256 `0f162f979d784be5b449c603236e1d4eba3f99abf9a289c1f6bad1167b017b7a` · 507,511 bytes · 108 files · made with the validated package from the clean company *Studio Master Final* (`48961eba-2562-4569-b42f-ee20312acdd0`) |
| Verification evidence and scripts | `~/paperclip-releases/studio-r1-v0.9.0/verification/` |
| Previous release for rollback | `~/paperclip-releases/studio-wizard-v0.8.5-native-first/plugin/starlein-paperclip-plugin-company-wizard-0.8.5.tgz` (SHA-256 `512029a5ddbff2fa8fa4b2051c77e8417b64dc4290f5c286dd73c7260756d77f` per the project record; not modified) |
| Validation instance | `~/paperclip-validation/studio-r1-20261127` (throwaway; contains test companies) |
| Recovery | tag `studio-r1-v0.9.0-local`; bundle under `~/paperclip-recovery/studio-rebuild-20261127/` (see §8) |

## 8. Source commits (local only; nothing pushed)

Base `c65dd59`. Commits on `feat_studio_rebuild`: `bc141d0` idle provisioning and preserved settings · `5528c7b` market-researcher · `c1a512b` studio preset and module · `db59f40` intake · `fb4baf4` form and 0.9.0 · `3f61b61` macOS download fix · `f39d532` Delivery release · `875f3d4` portable CEO skill · `df5ddb4` documentation · plus this report's commit (see the tag). Pre-existing uncommitted edits to `AGENTS.md` and `CLAUDE.md` and the untracked `.serena/` were preserved untouched.

The recovery bundle and tag were created after this report was committed; the exact tag target and the bundle's SHA-256 are in `~/paperclip-recovery/studio-rebuild-20261127/RECOVERY.txt`.
