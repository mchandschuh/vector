# B0018-03 — Update process guidance and resolve the logging defect

## Contract

Update the process skill and current-task dossier to require always-on completed Cline JSONL
conversation capture for live-agent diagnostics. The guidance must explicitly distinguish the
private diagnostic transcript from promotion-safe redacted evidence and must require tool
responses, not only tool calls.

Add focused regression tests and rerun the standalone P9 owner. Record the exact log path,
sequence, redaction/stream filtering evidence, exit code, and teardown result.

Resolution evidence: process guidance now requires always-on completed-content JSONL capture,
separate from promotion-safe logs. The current-task dossier records the `78fe946` implementation
commit and the standalone P9 artifact/failure evidence. P8 live-owner reruns remain outstanding.