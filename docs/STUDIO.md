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
| Supervision, gates, executive (Persian) reporting | CEO | `studio-orchestration` |
| Product definition, PRD, acceptance criteria, delivery planning | Product Owner | `studio-product-definition`, `backlog`, `auto-assign` |
| Market, user and innovation research; user flows | UX Researcher | `market-analysis`, `ux-review` |
| UI, screens, interactive prototype | UI Designer | `studio-prototyping`, `design-review` |
| Architecture, technical design, implementation plan | CTO | `studio-technical-design` |
| Frontend and backend implementation | Engineer | `codebase-audit`, `pr-workflow`, `test-driven-development`, `systematic-debugging` |
| Test strategy and verification | QA | `qa-review`, `systematic-debugging`, `verification-before-completion` |
| Threat modeling, security review | Security Engineer | `threat-model`, `security-review`, `pr-security-review` |
| Non-author code review and merge gate | Code Reviewer | `code-review`, `verification-before-completion` |
| CI, dependencies, release preparation | DevOps | `dependency-audit`, `release-process`, `infra-review` |
| Bilingual docs, user guides, What's New | Technical Writer | `project-docs` |

The CEO, and some other roles, also receive `*-fallback` skills. These are the Wizard's safety net: a fallback only acts when the primary owner is absent, so no phase ever has two active owners.

## Enabling the Studio

1. In the wizard choose **Studio** as the preset (manual or AI path). Keep the preset's modules and roles.
2. Set the repository step as usual. Workflow 1 may start without a repository.
3. On the review step, set **Gate 1** and **Gate 2** in *Studio decision gates*. Leave both at `human` unless you have approved an authority matrix.
4. For `delegated` or `auto`, open the file preview, review and edit `docs/authority-matrix.md` (fill every section 3 boundary), then enter the matrix version, your name and the approval date, and confirm. Without all four, the Wizard provisions that gate as `human` and shows the reason. The preview follows gate changes; text between `wizard-managed` markers is regenerated from the gate settings, and your edits elsewhere are kept.
5. Provision. The company is created idle:
   - routines are created **paused**;
   - the CEO timer heartbeat is **off**, and worker timer heartbeats are off as always;
   - the bootstrap issue, Board Operations and Hiring Plan stay **unassigned**;
   - no watchdog is attached, and nothing is woken.

## Safe activation

1. Review and approve the pending hires in Paperclip. The Wizard never auto-approves.
2. Connect the AI providers for this company (Claude Code / Codex), with the budgets and concurrency you want.
3. In the Wizard's Done step, run **Start bootstrap**. The CEO sets up goals, projects and labels, claims Board Operations and Hiring Plan, and creates the template issues in `backlog`. It starts no Studio workflow.
4. Routines: resume **Stall detection** if you want stall recovery. Keep **Backlog grooming** and **Auto-assign** paused until a workflow has passed Gate 2, because they generate and assign work. Resume **Dependency audit** and **Release readiness** only when a repository exists.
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
- **Hire-time model calls (Paperclip).** Paperclip verifies every new or reconfigured agent with an environment test that sends a short prompt ("hello probe") to the agent's model. It runs as soon as a hire needs no approval, after a pending hire is approved, and when an existing agent's configuration changes (a wizard re-run repoints instructions, so it re-verifies every reused agent). There is no setting to disable it. To keep a Studio import free of model calls, create the company in Paperclip first with **Require board approval for new agents** enabled, provision it with **Update existing company**, and do not approve hires until you intend to run agents. A new company created by the Wizard inherits Paperclip's default (no approval), so its hires are verified immediately.
- Paperclip stores hires as its native runner (`paperclip_runner` with `provider: codex` for Codex) when the runner is available, and fills an empty model with the adapter default.
- On a Paperclip instance other than `default`, set `companiesDir` in the plugin settings: the worker cannot see the instance home and otherwise writes generated files under `~/.paperclip/instances/default/companies`.
- A re-run reuses the existing bootstrap issue without refreshing its description.
- Paperclip's company export keeps routines (paused) and skills with support files, but not company `docs/` (gate and authority documents) or the executable bit of `find-polluter.sh`, and imported agents always start with the timer heartbeat off. After an import, re-run the wizard on the imported company to restore the Studio documents. Import with automations paused.

## Remaining live verification

Use one disposable company on a non-production instance:

1. Provision `studio` with default gates. Confirm in Paperclip: routines `paused`; CEO `heartbeat.enabled = false`; bootstrap, Board Operations and Hiring Plan unassigned; no runs started.
2. Open the Skills Store: `systematic-debugging` lists its support files, `find-polluter.sh` is executable, and each Superpowers skill includes `LICENSE`.
3. Re-run the Wizard against the same company: no duplicate skills; unchanged skills produce no writes.
4. Approve hires, run Start bootstrap once: a single CEO run; template issues created in `backlog`; no other agent wakes.
5. Export the company with Paperclip's company export, import it into a separate test organization, and confirm the same idle state (paused routines, timer heartbeats off, no runs).
6. Delete the disposable companies afterwards.

---

## راهنمای کوتاه اپراتور (فارسی)

**استودیو چیست؟** پریست `studio` یک «شرکت مادر» قابل‌استفادهٔ مجدد می‌سازد: تیم کامل مهندسی محصول که تا زمانی که شما آن را فعال نکنید و درخواستی ثبت نکنید، **بی‌کار (idle)** می‌ماند. پریست‌های اصلی Wizard تغییری نکرده‌اند.

**گیت‌ها:** گیت ۱ (جهت محصول) پیش از نمونه‌سازی UI/UX و گیت ۲ (مجوز ساخت) پیش از هرگونه کدنویسی تولیدی. هر گیت جداگانه روی `human`، `delegated` یا `auto` تنظیم می‌شود و پیش‌فرض هر دو `human` (تصمیم با اپراتور) است. حالت‌های `delegated` و `auto` فقط با تأیید کامل «ماتریس اختیارات» (`docs/authority-matrix.md`: نسخه، نام تأییدکننده، تاریخ و تأیید صریح) فعال می‌شوند؛ در غیر این صورت Wizard آن گیت را خودکار به `human` برمی‌گرداند.

**فعال‌سازی امن:**
۱. استخدام‌های در انتظار را در Paperclip بررسی و تأیید کنید (Wizard هرگز خودکار تأیید نمی‌کند).
۲. ارائه‌دهندگان هوش مصنوعی (Claude Code / Codex) را با بودجه و محدودیت هم‌زمانی دلخواه متصل کنید.
۳. در مرحلهٔ پایانی Wizard، **Start bootstrap** را اجرا کنید. مدیرعامل فقط ساختار را می‌سازد و کارها را در وضعیت `backlog` ایجاد می‌کند.
۴. روتین‌ها را با احتیاط از حالت توقف خارج کنید: «Backlog grooming» و «Auto-assign» را تا عبور یک گردش‌کار از گیت ۲ متوقف نگه دارید.
۵. درخواست خود را در کار **Submit a Studio request** بنویسید (نوع گردش‌کار، هدف، محدودیت‌ها) و آن را به مدیرعامل واگذار کنید؛ گردش‌کار فقط از همین لحظه شروع می‌شود.

**فراخوانی مدل هنگام استخدام:** Paperclip هر عامل جدید یا تغییرکرده را با یک «hello probe» (یک درخواست کوتاه به مدل) آزمایش می‌کند. برای جلوگیری از فراخوانی ناخواسته، ابتدا شرکت را در Paperclip با گزینهٔ «Require board approval for new agents» بسازید، سپس با «Update existing company» استودیو را روی آن اعمال کنید و استخدام‌ها را تا زمان آمادگی تأیید نکنید.

**محدودیت مهم:** ترتیب گیت‌ها و حدود اختیارات از طریق دستورالعمل عامل‌ها اجرا و در Paperclip ثبت می‌شوند؛ Paperclip به‌طور پیش‌فرض کار را بر اساس وضعیت گیت مسدود نمی‌کند. پیش از استفادهٔ واقعی، مراحل «Remaining live verification» را روی یک شرکت آزمایشی اجرا کنید.
