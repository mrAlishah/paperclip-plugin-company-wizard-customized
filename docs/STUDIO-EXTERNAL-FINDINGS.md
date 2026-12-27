# Studio external findings: reference to the canonical register

The **only maintained register** of external (Paperclip platform) findings is `workspace/context/personal/projects/paperclip_ai/paperclip_platform_findings.md` in Personal-SoT (PC-01 to PC-10 at remote `main` 56da82b). This repository does not keep a second register and does not turn these items into Suite work. The Suite's compatibility measures below are mitigations, not remediation of the platform.

## How Suite documents map to existing PC identifiers
| Suite topic (where it appears) | PC id | Suite-side measure (compatibility only) |
|---|---|---|
| Per-skill launch-argument growth (STUDIO-OPERATIONS "Skill budget") | PC-06 | 12-skill ceiling, `fallbackSkills: primary-only` |
| Run budgets, retries, pause/wake behavior (operating procedure) | PC-02, PC-03 | idle by default; one-agent-at-a-time procedure |
| Unresolved recovery action before an assignee runs | PC-07 | procedure: resolve the Recovery card first |
| Independent review, gate enforcement | PC-04 | native review stage on Delivery (see below); instructions for child issues |
| Navigator read-only is instruction-based | PC-05 | restricted-observe wording; no enforcement claimed |
| Agent browser QA, sandbox start-up | PC-08 | DOM-level tests only; browser acceptance is operator-run |
| Credential-path reads by the agent sandbox | PC-01 | none; operator awareness |
| Provider connection versus execution readiness | PC-09 | template pins no provider/model/effort |
| Gate decision needs a comment | PC-10 | documented API step |

## Candidate additions (observed in the 0.9.2 validation; for the canonical register, not accepted until written there)
Classification key: **defect** = behavior contradicting the platform's own contract; **design behavior** = works as built but surprises operators; **deployment observation** = about this local installation; **unverified** = not proven.

### Candidate A: Portable export/import omits agent permissions
- Owner: Paperclip Company Portability (native export/import). Classification: platform limitation (defect or gap not established).
- Evidence: isolated provider-free validation `~/paperclip-releases/studio-rc2-v0.9.2-rc1/verification/stage1.json` and `stage2.json`. After export and import into an empty instance, the Studio Navigator kept no manager, 600 s timeout, disabled heartbeat and concurrency 1, but its `canCreateAgents` and `canCreateSkills` came back `true` (source: `false`).
- Importance: a restrictive permission set does not survive template portability.
- Risk: 3/5 (Medium). Operational impact: an imported Navigator can create agents and skills unless the operator switches them off. Blocking: does not block import; blocks claiming governance-preserving import.
- Future capability: permissions carried in the portable agent format.
- Suite handling: documented post-import step; the Wizard never patches permissions on existing agents (native settings are preserved).

### Candidate B: New-agent defaults are permissive and unbounded
- Owner: Paperclip Agent Lifecycle / New-agent flow. Classification: design behavior.
- Evidence: a hand-created agent got `maxConcurrentRuns` 20, no run timeout and agent/skill creation enabled; Wizard hires set concurrency 1 explicitly.
- Importance: manual agents can overrun bounded-execution intent. Risk: 3/5. Impact: operator must tighten settings by hand. Blocking: no.
- Future capability: safer defaults or an organization-level default policy.

### Candidate C: Pending-hire configuration freeze
- Owner: Paperclip Agent Lifecycle. Classification: design behavior (HTTP 409 `pending_approval_agent_config_frozen`).
- Evidence: update-existing-company aborted on a pending hire until the Suite skipped frozen agents (fixed Suite-side, tested).
- Risk: 2/5. Impact: instruction/config sync cannot reach pending hires. Blocking: no. Future capability: documented, discoverable freeze semantics.

### Candidate D: Claude CLI sign-in link format versus parser
- Owner: Paperclip Claude adapter (setup-token parser). Classification: compatibility defect, mitigated per instance by `CLAUDE_CODE_FULL_SIGN_IN_LINK=1` (verified). CLI 2.1.332 prints a short link the parser rejects; the parser documents support to 2.1.306.
- Risk: 2/5 (recurs with future CLI versions). Blocking: no after the mitigation. Do not read this as a current sign-in failure (see PC-09).

### Candidate E: Paused manager blocks the reports' runs
- Owner: Paperclip Agent Lifecycle. Classification: design behavior ("escalation path is paused"). Risk 2/5. Impact: specialists silently do not run while the CEO is paused. Mitigation: Navigator has no manager; procedure for others.

### Addenda to existing entries (not new findings)
- **PC-08:** in the agent sandbox profile `node` cannot start without `OPENSSL_CONF`, there is no temp dir, and system Chrome is outside the allow-list. Evidence: BROWSER-QA-ASSESSMENT.md.
- **PC-05 attribution correction (unverified assumption):** the failed attempt to switch off the Navigator's task-assign permission was blocked by the controlling tool's permission classifier, not shown to be a Paperclip UI failure. Whether the Paperclip UI can switch it off remains untested.
- **Deployment observation (not a platform defect):** Studio R11 runs Core 99203b9f95 while the checkout has since moved to 9c1fd24642; nothing listens on port 3100.

## Open ownership question (needs the operator before any Suite work)
**Child-issue review enforcement.** The Suite now sets a native review stage on the Delivery issue itself (host-excludes the executor). Review issues the CEO creates later are outside what the Suite can template. Is enforcing those a Suite configuration task (if Paperclip allows templating them) or a platform capability request? Until decided, the Suite keeps instruction hardening for child issues.
