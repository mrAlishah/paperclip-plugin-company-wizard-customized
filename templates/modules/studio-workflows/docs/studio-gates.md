# Studio Decision Gates

| Gate | Decides | Placed before | Configured mode |
| --- | --- | --- | --- |
| Gate 1 — Product direction | Problem, product definition and MVP direction | UI/UX prototyping | `{{GATE1_MODE}}` |
| Gate 2 — Build authorization | Prototype and implementation scope | Any production coding | `{{GATE2_MODE}}` |

These are the company defaults chosen at provisioning. The operator may set different modes for a single request in its `studio-request` document. Only the operator changes modes or the authority matrix; agents never do.

## Modes

- **human** (default): the CEO prepares the decision packet and requests a first-class Paperclip approval or interaction from the board operator, then waits. Nothing behind the gate starts until the operator's decision is recorded.
- **delegated**: the CEO decides, but only within an operator-approved, versioned authority matrix recorded in the request's `studio-request` document. Without such a matrix, or outside its scope and risk limits, the gate behaves as **human**.
- **auto**: the gate passes when its written exit criteria are met, again only within that authority matrix. Anything outside it escalates to the operator. Without a matrix, the gate behaves as **human**.

Whatever the mode, irreversible, external-facing, sensitive, security-relevant or material budget decisions escalate to the operator.

## Recording

Each decision is an issue document on the request's parent issue: `gate-1-decision` or `gate-2-decision`, containing the mode, who decided, the inputs (artifact links), the approved scope, conditions and risks. A revision returns to the phase that produced the rejected artifact.

## Enforcement status

Be precise when reporting on these gates:

- **Instruction-level**: agent instructions forbid prototype work before Gate 1 and production coding before Gate 2.
- **Recorded natively**: decisions use Paperclip approvals or interactions and issue documents, so they are auditable.
- **Not platform-enforced by this template**: Paperclip does not block issue creation, status changes, commits or merges based on gate state as configured here. Do not describe a gate as runtime-enforced unless a Paperclip mechanism (for example an issue dependency or an approval stage) has been configured for that project **and** verified to block the work.
