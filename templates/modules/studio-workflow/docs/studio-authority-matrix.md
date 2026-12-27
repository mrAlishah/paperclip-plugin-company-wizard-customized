# Studio Authority Matrix

Version: 1 — **Status: draft, not approved by an operator**

Gate decisions in this release are made by the operator (`human`). The `delegated` and `auto` modes exist in the design but are **restricted**: they stay unavailable until an operator approves a matrix version and records the approval. No agent may approve, change or extend this matrix.

## Human decisions (always)

- Gate 1 and Gate 2 approval.
- Scope expansion beyond the approved request.
- Merge, deployment and release authorization.
- Spending, budget and security decisions.
- Any irreversible or external-facing action.
- Changing gate modes, this matrix or a blocker you did not create. One exception: the owner of Delivery adds the new review and QA tasks of a rework round as blockers of Delivery.

## Agent authority

- Decompose the current unblocked phase into issues.
- Produce research, design, specification and verification artifacts.
- Request changes or escalate.

An agent never grants itself privileges and never acts outside the approved request.
