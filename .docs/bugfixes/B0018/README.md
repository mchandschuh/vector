# B0018 — Always persist completed Cline conversations for live-agent diagnosis
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Ensure every live Cline session writes a private JSONL conversation artifact to disk,
including completed model messages, model tool calls, host tool responses, and terminal
session outcomes. Streaming token/chunk events must not be persisted. The artifact must be
available on success, rejection/retry, timeout, abort, and failure so a model/tool boundary
can be reconstructed without rerunning the provider.

This bugfix is prompted by the P9 requirement-author live run
`targeted-p9-requirement-author-1790285411-1193726`, where the owner log proved repeated
proposal calls but could not show the exact prompt, proposal arguments, rejection feedback,
or follow-up model messages because `safeTrace()` and the promotion event logger removed them.

## Observed defect

The current Cline path has two incompatible logging behaviors:

1. `ClineAdapter` and the SDK client expose prompt/tool/response details through diagnostic
   events, but the P9 owner reduces them to lifecycle-only `safeTrace()` fields.
2. `scripts/live_audit_event_log.js` intentionally redacts `prompt`, `content`, `context`,
   `question`, `rationale`, and tool payloads for promotion-safe evidence.

That safe evidence boundary is appropriate for aggregate receipts, but it is insufficient for
diagnosing a failed model/tool conversation. The automation/orchestrator precedent already
solves the required shape: `RoleEventLogger` drops `chunk`, `content_start`, and
`content_update`, while retaining completed `content_end` messages, tool hooks/results,
usage, lifecycle, and errors in JSONL with metadata and recursive secret redaction.

## Required outcome

1. Every live Cline owner creates a private completed-conversation JSONL artifact before the
   provider session begins; no opt-in diagnostic flag is required.
2. The artifact records the exact model-facing system prompt and transient prompt, completed
   model messages, model tool-call arguments, host tool responses, and terminal/session errors.
3. Streaming token deltas, `chunk` duplicates, and other incomplete message events are omitted.
4. Tool calls and tool responses are recorded as separate completed records, including the
   operation ID, provider tool-call ID where available, complete payload, and outcome. Only
   structural filesystem/serialization safety limits apply; completed content is not preview-
   truncated or omitted.
5. API keys, database passwords, authorization headers, bearer tokens, and equivalent secrets
   are always redacted. The conversation artifact is private, root-contained, and described by
   a digest/metadata sidecar.
6. The promotion-safe redacted event log and allowlisted live evidence receipt remain separate
   and unchanged in authority. The private conversation descriptor may be linked from the
   owner’s diagnostic output, but raw conversation content must not enter the promotion receipt.
7. Failed and timed-out sessions close the conversation artifact and retain the last completed
   model/tool exchange for diagnosis.

## Ownership and boundaries

| Concern | Owner | Scope |
| --- | --- | --- |
| Completed conversation capture/filtering | B0018-01 | Reusable Cline conversation JSONL logger and SDK event mapping |
| P9 owner wiring and exact host tool responses | B0018-02 | ClineAdapter/P9 runtime/owner trace integration |
| Regression evidence and process guidance | B0018-03 | Tests, process skill, bugfix/current-task documentation, live observation |

Do not log API keys, database credentials, authorization headers, raw provider transport
secrets, or unbounded streaming output. Do not merge the private conversation into the
promotion-safe event log. Do not weaken tool authorization, schema validation, lease expiry,
session timeout, or P9-54 receipt gating.

## Planned validation

```bash
npm test -- --run tests/unit/runner/ClineConversationLogger.test.ts tests/unit/runner/ClineAdapter.host-context.test.ts
npm run typecheck
node --check src/runner/ClineConversationLogger.mjs
node --check scripts/test/phase9_requirement_author_live_test.js
node --check scripts/test/requirement_author_live_runtime.mjs
node automation/test/role_event_logger_test.js
git diff --check
```

Authorized live validation uses a fresh disposable PostgreSQL fixture and the standalone
P9 owner. The run must leave a completed conversation JSONL artifact even when the provider
session fails, and the log must show completed model/tool/result records without streaming
noise.

## Current status

Implementation is complete in `78fe946` (`P9-42: Add completed Cline conversation JSONL
diagnostics`). The standalone P9 rerun produced a complete private conversation artifact on
failure: 54 persisted events, 11 model-request turns, 10 model tool calls, 10 host calls, 10
host responses, zero streaming events, zero serialization errors, and no credential-pattern
leakage. The artifact captured exact `AFFECTED_REF_OUT_OF_SCOPE` feedback and the model's
successive invalid reference corrections.

The P9 owner still failed closed at manifest expiry before producing a provider-backed receipt;
P9-54 remains blocked. P8 live-owner reruns after the shared logger wiring are still required
before B0018 can move to `COMPLETED_EVIDENCE_DOCUMENTED`. P9-55 remains unopened.