# B0018-01 — Implement the completed Cline conversation logger

## Contract

Create a reusable root-contained JSONL logger modeled on
`automation/lib/orchestrator/role_event_logger.js`. It must accept the exact composed prompt,
filter SDK events to completed messages/tool lifecycle/results/usage/errors, redact credentials,
preserve complete non-streaming payloads, and write a metadata sidecar with counts and digests.

## Required records

- `session_start` with exact system/transient prompt fields;
- completed model text/reasoning messages;
- model tool-call arguments;
- host tool responses;
- usage, provider/session lifecycle, failure, timeout, and abort records.

Streaming `chunk`, `content_start`, and `content_update` events are not persisted.

## Evidence

Unit tests inject representative SDK events and assert exact completed values remain, streaming
events are absent, tool responses are present, secrets are absent, and failure close produces a
descriptor.

Implementation evidence: commit `78fe946`; focused logger/adapter/SDK tests, typecheck, syntax
checks, and the existing automation `RoleEventLogger` regression passed.