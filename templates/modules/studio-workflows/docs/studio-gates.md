# Studio Decision Gates

<!-- wizard-managed:gate-modes -->
| Gate | Decides | Placed before | Effective mode |
| --- | --- | --- | --- |
| Gate 1 — Product direction | Problem, product definition and MVP direction | UI/UX prototyping | `{{GATE1_MODE}}` |
| Gate 2 — Build authorization | Prototype and implementation scope | Any production coding | `{{GATE2_MODE}}` |

{{GATE_REQUEST_NOTE}}
<!-- /wizard-managed:gate-modes -->

These are the company defaults chosen at provisioning. The operator may set different modes for a single request in its `studio-request` document. Only the operator changes modes or the authority matrix (`authority-matrix.md`); agents never do.

## Modes

- **human** (default): the CEO prepares the decision packet and requests a first-class Paperclip approval or interaction from the board operator, then waits. Nothing behind the gate starts until the operator's decision is recorded.
- **delegated**: the CEO decides, but only inside the approved authority matrix (`authority-matrix.md`, Status `approved`, same version recorded in `studio-request`). Otherwise the gate is **human**.
- **auto**: the gate passes when its written exit criteria are met, again only inside that approved matrix. Anything outside it escalates. Otherwise the gate is **human**.

Whatever the mode, the escalation conditions in `authority-matrix.md` always go to the operator.

## Recording

Each decision is an issue document on the request's parent issue: `gate-1-decision` or `gate-2-decision`, with the fields required by `authority-matrix.md` section 5. A revision returns to the phase that produced the rejected artifact.

## What is enforced, and by what

Report these categories accurately; never call an instruction-level rule "enforced by Paperclip".

| Behavior | Enforced by | Evidence |
| --- | --- | --- |
| Paused routines do not run on schedule | Paperclip | Scheduled triggers fire only for routines with status `active` |
| No CEO timer heartbeat while idle | Paperclip | Agent runtime config `heartbeat.enabled: false` |
| Unassigned or `backlog` issues do not wake agents | Paperclip | Assignment wakeups skip unassigned and `backlog` issues |
| New agents wait for board approval (when the instance requires it) | Paperclip | Governed hire requests; the Wizard never auto-approves |
| The executor cannot fill its own review stage | Paperclip | `executionPolicy` excludes the original executor |
| `delegated`/`auto` without an approved matrix become `human` at provisioning | Company Wizard | Gate resolution at provisioning time |
| Gate order, no prototype before Gate 1, no production code before Gate 2 | Agent instructions | This document and the Studio skills |
| Authority limits, escalations and single-owner phases | Agent instructions | `authority-matrix.md`, `studio-workflows.md` |

The Paperclip rows are taken from the Paperclip source. Confirm them on your own instance before relying on them. Paperclip does not block issue creation, status changes, commits or merges based on gate state as configured here. Treat a gate as platform-enforced only after a blocking Paperclip mechanism, such as an issue dependency or an approval stage, has been configured for that project **and** verified to block the work.
