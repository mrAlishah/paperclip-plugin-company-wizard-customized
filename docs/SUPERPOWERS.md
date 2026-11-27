# Superpowers skills in the Studio

The `superpowers-engineering` module installs four pinned [obra/superpowers](https://github.com/obra/superpowers) skills (MIT) for Studio agents. The pinned version, tag, commit and a sha256 for every file are in `templates/external-skills/superpowers/source.json`. Every installed `SKILL.md` ends with a Paperclip integration section: Paperclip is the only orchestrator, and uninstalled Superpowers workflows are background reading only. Do not add planning, subagent, worktree, review-request or release skills.

| Skill | Roles |
| --- | --- |
| `test-driven-development` | engineer |
| `systematic-debugging` | engineer, qa, devops |
| `verification-before-completion` | engineer, qa, devops, code-reviewer, security-engineer |
| `receiving-code-review` | engineer, devops |

Role mappings live in `templates/modules/superpowers-engineering/module.meta.json`. An update never changes them.

## Updating the pinned version (explicit, reviewed, never automatic)

```bash
node scripts/vendor-superpowers.mjs verify              # vendored tree matches source.json
node scripts/vendor-superpowers.mjs check               # bundled vs latest upstream release
node scripts/vendor-superpowers.mjs fetch v7.0.3        # dry run: validate, diff, flag review lines
node scripts/vendor-superpowers.mjs fetch v7.0.3 --accept
```

The script accepts only a release tag or a full commit. It rejects symlinks, hidden or unsafe paths, unsupported file types, any script or executable bit other than the already approved `find-polluter.sh`, references to skills that are not approved, a missing or non-MIT LICENSE, and malformed frontmatter. It flags, for human review, lines that mention worktrees, subagents, dispatching agents, pushing, merging or installing. Read every changed line as an instruction to an agent, then run the targeted tests and build a new plugin version. Roll back with `git checkout -- templates/external-skills` (or revert the commit) and run `verify`.

## Updating companies that already exist

Updating the source or the package does not change any company. Verified on Paperclip 2026.1106.0 (isolated, provider-free):

1. Enable *Require board approval for new agents* if it is off (the Wizard refuses an idle Studio otherwise, because Paperclip would verify each hire with a model call), and take a native database backup and export.
2. Run *Update existing company* with the `studio` preset. It can take longer than the host's 30 s action limit; the result may then show a timeout while the work continues. Check the company before retrying.
3. **Content** of Wizard-managed skills is updated in place, support files first and `SKILL.md` last. A skill whose `SKILL.md` lacks the Company Wizard marker is treated as operator-owned and kept, with a warning.
4. **Assignments** are add-only: missing skills are added to agents, nothing is removed. Agents whose references are unpinned (the default) see changed content immediately; pinned references would not.
5. The update repoints each reused agent's instruction file and root paths to the regenerated company directory (the Wizard owns these) and the host bumps its lifecycle version. Model, adapter, effort, runtime, permissions, metadata and title are not touched, and lifecycle state did not change in testing.
6. Adapters without skill sync (for example `process`) report "does not implement skill sync yet" as a warning.
7. Roll back by deploying the previous package and re-running the update: managed skill content returns to the earlier version (verified, including support files). Added assignments are not removed; remove them natively or restore the backup.

This does not prove zero provider calls in a connected environment. Native verification of agents progresses by itself over time, with or without an update.
