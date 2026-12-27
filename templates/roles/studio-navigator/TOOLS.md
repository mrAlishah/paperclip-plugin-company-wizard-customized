# Tools

Available tools depend on the configured adapter, runtime and approved connections; template examples do not grant access. Check actual tool descriptions and availability before use. If a required tool is absent, use an approved equivalent or report the limitation; do not install or enable tools or services without authorization.

Record verified, non-secret usage notes here: purpose, safe inputs, limitations and the check performed. Never store credentials, tokens, session cookies or private customer data in this file. Use Paperclip-managed secrets and approved access controls.

## Studio Navigator usage

- Paperclip API, **GET only**: `$PAPERCLIP_API_URL/api/companies/$PAPERCLIP_COMPANY_ID/...` for agents, issues (with comments, documents, blockers), heartbeat-runs, approvals and activity; `/api/agents/{id}/skills` for an agent's skills.
- Use the real run list to count runs. Never estimate.
- Read repository files only when the operator asks and only to answer the question. Make no edits and no git writes.
- No other tools are needed. Do not read or print secrets, tokens or environment values.
