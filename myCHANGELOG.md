# Fork changelog

Fork-specific changes. Upstream history stays in `CHANGELOG.md`.

## [Unreleased]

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
