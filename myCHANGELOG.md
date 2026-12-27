# Fork changelog

Fork-specific changes. Upstream history stays in `CHANGELOG.md`.

## [Unreleased]

## [0.9.8] - 2026-12-27

### Changed

- **Start page** — the four choices are full-width rows on a wider page, with the title on the left and the details on the right, so their text wraps less.

## [0.9.7] - 2026-12-27

### Added

- **Standard agent settings in a preset** — `provisioning.agents` in `preset.meta.json` sets adapter, model, run timeout, permissions and connection for the team and per role. New hires only; a team adapter or model chosen in the wizard wins; other presets are unchanged.
- **Studio template 0.4.0** — CEO, CTO and Code Reviewer on Claude Sonnet 5.6, Technical Writer on Claude Haiku 5.5, everyone else on the host's Codex default; timeout 600 s (Software Engineer, QA and DevOps 900 s); creating agents and skills set to off (the CEO needs one manual step after approval, see `docs/STUDIO-OPERATIONS.md`); each agent uses the operator's default account (no account or key in the template).

- **Setup guide** — `docs/STUDIO-SETUP.md`: install Paperclip, this plugin and the Studio company on a new Linux computer.

## [0.9.6] - 2026-12-27

### Changed

- **Delivery is a graph of four tasks** — releasing a request now creates Implementation (Software Engineer), Code review (Code Reviewer), QA verification (QA Engineer, when provisioned) and Delivery (CEO), linked with native blockers before the first one is assigned. An interrupted release can be repeated and continues where it stopped.
- **One native review stage** — Delivery keeps a single final stage for the Code Reviewer, because Paperclip's native Runner can only record approval of the final stage. QA is its own task instead of a second stage.
- **Status reporting** — every generated `AGENTS.md` tells native agents to report with `paperclip_finish` or `paperclip_block`; other adapters keep setting the status themselves.

### Fixed

- **Agents cannot use operator actions** — the plugin refuses every action called by an agent; before, an agent key could reach actions such as approving hires.
- **Paused roles** — Discovery warns only about roles the request needs.
- **Paperclip URL** — the plugin no longer falls back to `http://localhost:3100`; it uses the configured URL or the instance that opened the wizard, and otherwise stops with an error.
- **Shared documents** — each agent gets its own copy of the documents it links, so the links also open in the native Runner.
- **Repositories without a remote** — the Git workflow accepts a local commit as done.

### Added

- **Superpowers skills (pinned v7.0.2)** — `superpowers-engineering` module with four skills, support files, provenance and role mappings; `scripts/vendor-superpowers.mjs` for explicit, validated, reversible updates.
- **Skill support-file synchronization** — pinned support files are written and read back; operator-owned skills (no Company Wizard marker) are never overwritten.
- **Duplicate-company guard** — a new company is not created while a same-name company exists; guidance after an ambiguous timeout.
- **Hire-approval preflight** — idle presets refuse companies that start new agents without board approval.

- **Studio preset (template 0.2.0)** — idle product-engineering studio with a research-led role set, workflow and authority documents, and a portable CEO process skill.
- **`market-researcher` role** — primary owner of market analysis and competitive intelligence; UX Researcher and Customer Success become fallbacks.
- **Studio request intake** — `studio-create-request` builds a gated, idempotent native issue tree (Request → Discovery → Gate 1 → Prototype → Gate 2), verified by read-back before Discovery is released; wizard entry *Submit a Studio request*.
- **Delivery release** — `studio-release-delivery` creates Delivery only after the operator's recorded Gate 2 approval.
- **Idle provisioning** — preset flag `provisioning.idleByDefault` (paused unassigned routines, no CEO timer, deferred assignments and watchdog, no permission-bypass flags, no module-level issues).

### Changed

- **Reused agents are never overwritten** — the `updateExistingAgents` option is ignored with a warning and its checkbox is removed.
- **Plugin version 0.9.1, Studio template 0.2.1** — package and manifest versions aligned.

### Fixed

- **Existing-company update** — document writes handle `baseRevisionId`, so re-runs reach agents and skill assignment.

- **Remote template refresh on macOS** — the download containment check now resolves the symlinked temporary directory.
