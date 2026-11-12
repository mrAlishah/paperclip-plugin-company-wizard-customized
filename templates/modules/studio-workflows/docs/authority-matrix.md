# Studio Authority Matrix

<!-- wizard-managed:authority-status -->
| Field | Value |
| --- | --- |
| Status | {{AUTHORITY_STATUS}} |
| Version | {{AUTHORITY_VERSION}} |
| Approved by | {{AUTHORITY_APPROVED_BY}} |
| Approved on | {{AUTHORITY_APPROVED_AT}} |
<!-- /wizard-managed:authority-status -->

**Rule.** `delegated` and `auto` gate modes may be used only while **Status is `approved`** and the request's `studio-request` document records this same version. In every other case, including a draft, a missing field, a version mismatch or doubt, the gate is decided by the operator (`human`). A changed matrix is a new version and needs the operator's approval again; record it in the change log below.

The Company Wizard writes the header above only from an operator approval entered at provisioning (version, approver, date and an explicit confirmation). Without one the matrix stays a draft, and the Wizard provisions every gate as `human`. Text between `wizard-managed` markers is regenerated from the Wizard's gate settings; edit everything else.

## 1. Who can approve

| Decision | `human` mode | `delegated` mode | `auto` mode |
| --- | --- | --- | --- |
| Gate 1 — product direction | Board operator | CEO, inside sections 2 and 3 | Exit criteria met, inside sections 2 and 3 |
| Gate 2 — build authorization | Board operator | CEO, inside sections 2 and 3 | Exit criteria met, inside sections 2 and 3 |
| Changing gate modes or this matrix | Board operator only | Board operator only | Board operator only |

No agent approves its own artifact, raises its own authority, or approves anything the operator explicitly reserved in the request.

## 2. Permitted decision scope

A delegated or automatic decision may only:

- accept MVP scope, prototype iterations or an implementation plan that stays inside the goals, constraints and features stated in the operator's request;
- approve tasks that each trace to an accepted acceptance criterion;
- choose between alternatives the CTO documented as comparable in risk.

Anything not listed here is out of scope and goes to the operator. Edit this list before approving the matrix.

## 3. Risk and budget boundaries

Set every value before approving. An empty value means **zero**: any amount escalates.

| Boundary | Limit |
| --- | --- |
| Estimated agent spend per gate decision | |
| Estimated agent spend per sprint | |
| Calendar time added to the plan | |
| New paid third-party services or licenses | none allowed |
| New production dependencies | |

## 4. Escalation conditions

Always escalate to the operator, whatever the mode, when a decision:

- is irreversible, external-facing (publishing, customer contact, deployment) or legally significant;
- touches credentials, personal data, security controls or access rights;
- exceeds any section 3 boundary, or a boundary is unset;
- expands scope beyond the request, or conflicts with an earlier operator decision;
- has unresolved disagreement between the phase owners.

## 5. Audit requirements

Every gate decision is recorded as the issue document `gate-1-decision` or `gate-2-decision` on the request's parent issue, containing:

- mode, matrix version, and who decided (agent or operator);
- inputs: links to the artifacts reviewed;
- approved scope and conditions;
- each section 3 boundary with its estimated value;
- risks, escalations considered, and the timestamp.

The CEO links the decision in a comment on the parent issue. The operator may revoke a delegated or automatic decision; the gate then runs again in `human` mode.

## Change log

<!-- wizard-managed:authority-log -->
| Version | Date | Change | Approved by |
| --- | --- | --- | --- |
| {{AUTHORITY_VERSION}} | {{AUTHORITY_APPROVED_AT}} | Initial matrix | {{AUTHORITY_APPROVED_BY}} |
<!-- /wizard-managed:authority-log -->
