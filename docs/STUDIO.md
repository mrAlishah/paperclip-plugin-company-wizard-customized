# AI-Native Product Engineering Studio

The `studio` preset provisions a reusable **master company**: a complete product-engineering team that stays **idle** until you activate it and submit a request. It is opt-in. The 15 original presets are unchanged.

## Capabilities

- Three workflows, each a sequence of single-owner phases with named hand-offs (`docs/studio-workflows.md`):
  1. **New Idea → MVP**: discovery, PRD, architecture, Gate 1, user flows, prototype, Gate 2, delivery.
  2. **Existing Repository/Fork → Development**: codebase audit, change definition, design, gates, delivery.
  3. **Existing Source Code → Stabilization and Modernization**: assessment, threat model, characterization-tests-first plan, Gate 2, incremental delivery.
- Two decision gates, **Gate 1 (product direction)** before UI/UX prototyping and **Gate 2 (build authorization)** before any production coding. Each is set independently to `human`, `delegated` or `auto`, and both default to `human`.
- A versioned **authority matrix** (`docs/authority-matrix.md`) with approvers, decision scope, risk and budget boundaries, escalation conditions and audit requirements.
- Pinned [obra/superpowers](https://github.com/obra/superpowers) 7.0.1 engineering skills (MIT) with their support files and provenance.
- Paperclip remains the only orchestrator for assignment, review stages, worktrees, approvals, merge and deployment.

## Role ownership

| Capability | Owner (primary) | Studio skill or module |
| --- | --- | --- |
| Supervision, gates, executive reporting | CEO | `studio-orchestration` |
| Product definition, PRD, acceptance criteria, delivery planning | Product Owner | `studio-product-definition`, `backlog`, `auto-assign` |
| Market, user and innovation research; user flows | UX Researcher | `market-analysis`, `ux-review` |
| UI, screens, interactive prototype | UI Designer | `studio-prototyping`, `design-review` |
| Architecture, technical design, implementation plan | CTO | `studio-technical-design` |
| Frontend and backend implementation | Engineer | `codebase-audit`, `pr-workflow`, `test-driven-development`, `systematic-debugging` |
| Test strategy and verification | QA | `qa-review`, `systematic-debugging`, `verification-before-completion` |
| Threat modeling, security review | Security Engineer | `threat-model`, `security-review`, `pr-security-review` |
| Non-author code review and merge gate | Code Reviewer | `code-review`, `verification-before-completion` |
| CI, dependencies, release preparation | DevOps | `dependency-audit`, `release-process`, `infra-review` |
| Documentation, user guides, What's New | Technical Writer | `project-docs` |

Some roles also receive `*-fallback` skills from shared modules (for example backlog health or stall detection). Studio phases are not handed to a fallback automatically. If a specialist role is not part of the company, its Studio skill is still installed on the next role in its owner chain (often the CEO), but only as a capability: the skill tells that role not to start the phase without your explicit, recorded approval. When a phase owner is not hired, is pending approval, paused or blocked, the CEO stops the workflow at that phase and escalates to you; another role, including the CEO, takes a phase only with your explicit approval, recorded on the parent issue. The CEO reviews deliverables and returns incomplete ones to their owner instead of completing them itself.

## Enabling the Studio

1. In the wizard choose **Studio** as the preset (manual or AI path). Keep the preset's modules and roles.
2. Set the repository step as usual. Workflow 1 may start without a repository.
3. On the review step, set **Gate 1** and **Gate 2** in *Studio decision gates*. Leave both at `human` unless you have approved an authority matrix.
4. For `delegated` or `auto`, open the file preview, review and edit `docs/authority-matrix.md` (fill every section 3 boundary), then enter the matrix version, your name and the approval date, and confirm. Without all four, the Wizard provisions that gate as `human` and shows the reason. The preview follows gate changes; text between `wizard-managed` markers is regenerated from the gate settings, and your edits elsewhere are kept.
5. Provision. The company is created idle:
   - new agents require board approval: the Wizard turns on **Require board approval for new agents** for a company it creates, and refuses an existing company without it (see the preflight on the review step);
   - routines are created **paused** (unassigned while their agent awaits hire approval);
   - the CEO timer heartbeat is **off**, and worker timer heartbeats are off as always;
   - the bootstrap issue, Board Operations and Hiring Plan stay **unassigned**;
   - no watchdog is attached, and nothing is woken.

## Safe activation

1. Review and approve the pending hires in Paperclip. The Wizard never auto-approves.
2. Connect the AI providers for this company (Claude Code / Codex), with the budgets and concurrency you want.
3. In the Wizard's Done step, run **Start bootstrap**. The CEO sets up goals, projects and labels and creates the template issues in `backlog`, **unassigned**, each with `Intended owner: <role>` as its first line, then marks the bootstrap issue `done`. It leaves Board Operations and Hiring Plan unassigned, assigns no agent (pending hires cannot be assigned and every assignment wakes its agent), and starts no Studio workflow. After approving hires, assign each issue to its intended owner when you want that work to start.
4. Routines: assign the agent named in the provisioning warning to any unassigned routine when you resume it. Resume **Stall detection** if you want stall recovery. Keep **Backlog grooming** and **Auto-assign** paused until a workflow has passed Gate 2, because they generate and assign work. Resume **Dependency audit** and **Release readiness** only when a repository exists.
5. Submit work through the **Submit a Studio request** issue: the workflow, target, goals and constraints, and any per-request gate modes. Then assign it to the CEO. That assignment is what starts a workflow.

## Configuring gates later

- Company defaults are recorded in `docs/studio-gates.md`. Per-request modes go in the request; the CEO records them in the `studio-request` document.
- `delegated`/`auto` are valid only while `docs/authority-matrix.md` shows **Status `approved`** and the request records the same version. A changed matrix is a new version and needs your approval again.
- See the enforcement table in `docs/studio-gates.md`. Gate order and authority limits are **agent instructions**, recorded through Paperclip approvals and issue documents. Paperclip does not block work based on gate state unless you configure and verify a blocking mechanism for a project.

## Known limitations

- Gate ordering, phase ownership and authority limits are instruction-level, not platform-enforced.
- One Engineer agent covers frontend and backend. Hire a second Engineer for parallel capacity; ownership stays per issue.
- A continuous innovation/ideation pipeline is not scheduled (deferred, to keep the company idle and low-cost).
- Gate modes can be changed after provisioning only by editing documents; there is no post-provisioning UI.
- Re-running the Wizard on an existing company updates Wizard-marked skills to the current templates and overwrites edits made inside them; skills without the Wizard marker are never touched.
- Applying `studio` to an **existing** company does not change the timer heartbeat of agents it reuses unless you opt in to updating existing agents. Use a new company for a clean idle Studio.
- **Hire-time model calls (Paperclip).** Paperclip verifies every new or reconfigured agent with an environment test that sends a short prompt ("hello probe") to the agent's model. It runs as soon as a hire needs no approval, after a pending hire is approved, and may run again when an approved agent's configuration changes (a Wizard re-run repoints instructions for every reused agent). There is no setting to disable it. The Studio therefore requires **Require board approval for new agents**: the Wizard enables it on a company it creates before the first hire, and refuses an existing company without it. No hire is verified until you approve it. Approve hires only when the company has the AI providers and budgets you intend to use.
- While any agent awaits hire approval, Paperclip does not allow its configuration to change, so the Wizard refuses to re-run on that company until the hires are approved or rejected.
- Paperclip stores hires as its native runner (`paperclip_runner` with `provider: codex` for Codex) when the runner is available, and fills an empty model with the adapter default.
- `companiesDir` is required: set it to this instance's companies directory (for example `~/.paperclip/instances/default/companies`). The worker cannot see the instance home, so the Wizard does not guess. Each directory is bound to one Paperclip instance by a `.company-wizard-instance.json` marker.
- A re-run refreshes only the `wizard-managed:bootstrap` block of the bootstrap issue. A bootstrap issue created by an earlier Wizard version has no marker and is left unchanged (the run warns).
- Paperclip issue updates have no revision check; the Wizard re-reads the description immediately before writing its block.
- **Automatic native retries (Paperclip).** When a native run fails after starting, Paperclip's recovery resumes the same run up to 3 times within about a minute (`maxAttempts: 3`, not configurable). Pausing the agent stops further attempts; a board **Cancel** of the failed run ends the pending retry and settles its accounting. The Wizard does not change this behavior.
- **Codex session recovery.** Paperclip keeps one saved Codex session per agent and issue. An `issue_assigned` wake starts a fresh session; comment and child-completion wakes resume the saved one. A resumed run can fail before reaching the model with `pending_accounting_reconciliation` (seen once in testing, not reproduced in later resumed runs). If it happens, cancel the failed run, then continue on a new issue or with a fresh-session wake.
- **Subscription usage.** With a ChatGPT/Codex subscription connection, Paperclip records cost as `subscription_included` ($0.00). Its budgets count billed cents, so they do not cap subscription usage; your plan's quota is the real limit. Paperclip does not cap the number of on-demand runs either, so supervise runs while a workflow is active.

## Export and import

Paperclip's company export keeps agents, routines (paused), issues with their documents, and skills with support files. It does not keep company `docs/` (gate and authority documents) or support-file executable bits, and it truncates issue descriptions (about 1,200 characters). The Wizard therefore saves a Studio state document (`company-wizard-studio` on Board Operations) that the export carries.

1. Export with company, agents, projects, issues and skills; import into a new company with **automations paused**. Imported agents start paused with the timer heartbeat off. They are not hire requests, so importing is itself the approval. The company's hire-approval setting is imported.
2. In the Wizard choose **Update existing company**, pick the imported company and the `studio` preset. On the review step the Wizard restores the saved gate settings and the documents after checking every checksum. An authority approval belongs to the company it was given for: in an imported company the source company's approval is shown as a historical record only, both gates restore as `human`, and `delegated`/`auto` take effect only after you approve the authority matrix for the imported company. (A re-run on the original company keeps its own approval if it still matches the saved matrix.)
3. Provision. The Wizard writes the documents, points the agents at them, adopts the imported skills (restoring `find-polluter.sh`'s executable bit) and refreshes the truncated bootstrap issue. A second run changes nothing.
4. Paperclip's bundled skills (for example `paperclip-board`) are imported with a `-2` suffix when the instance already has them; agents keep their assignment to the renamed copies.

## Remaining live verification

Use one disposable company on a non-production instance:

1. Provision `studio` with default gates. Confirm in Paperclip: routines `paused`; CEO `heartbeat.enabled = false`; bootstrap, Board Operations and Hiring Plan unassigned; no runs started.
2. Open the Skills Store: `systematic-debugging` lists its support files, `find-polluter.sh` is executable, and each Superpowers skill includes `LICENSE`.
3. Re-run the Wizard against the same company: no duplicate skills; unchanged skills produce no writes.
4. Approve hires, run Start bootstrap once: a single CEO run; template issues created in `backlog`; no other agent wakes.
5. Export and import as described above, then confirm the same idle state (paused routines, timer heartbeats off, no runs), identical document checksums, and that both gates restored as `human` with the source approval shown only as a historical record.
6. Delete the disposable companies afterwards.
