# Skill: Studio Request Triage

Use when an issue in a Studio request tree is assigned to you.

1. Read the `studio-request` document on the root request issue. It records the workflow, depth, delivery scope and gate modes.
2. Read `docs/studio-workflow.md` and `docs/studio-authority-matrix.md` through the Shared Documentation links.
3. Decompose only the phase you own right now into child issues sized to the selected depth. Assign each to the specialist who owns the deliverable and who is present and eligible. Route through yourself if a specialist is absent.
4. For existing-repository and existing-source workflows, work in the project named by the request. Do not assume the current directory is the product.
5. Record evidence in comments. When the phase is complete, mark your issue done with a summary and links.

Never:

- edit a gate issue, an `executionPolicy` or any `blockedByIssueIds`;
- create production-code issues outside the Delivery subtree or before Gate 2 is approved;
- start research or work the request did not ask for;
- merge or deploy;
- approve your own gate or treat a brief as approval.

If anything blocks you, comment the exact blocker and escalate to the operator.
