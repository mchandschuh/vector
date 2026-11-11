# B0017-02 — Capture redacted event logs and validate evidence handoff

## Contract

Every Phase 08 live owner writes a current-run safe JSONL event log and metadata descriptor.
The logger captures SDK lifecycle, transport, tool, usage, and error events through the existing
trace seam, applies bounded redaction, and never records API keys, prompts, raw transcripts, or
unbounded tool content. The live evidence ledger carries only an allowlisted descriptor and the
final gate verifies the descriptor before accepting each owner receipt.

## Affected artifacts

- `/home/michael/src/personal/vector/automation/lib/cline_sdk_client.js`
- `/home/michael/src/personal/vector/scripts/live_audit_evidence.js`
- `/home/michael/src/personal/vector/scripts/test/phase8_real_agent_javascript_test.js`
- `/home/michael/src/personal/vector/scripts/test/phase8_real_agent_python_test.js`
- `/home/michael/src/personal/vector/scripts/test/phase8_final_gate_test.js`
- focused event/evidence tests

## Evidence

Unit tests prove redaction, bounded event serialization, descriptor validation, and receipt
handoff. A fresh live owner proves the artifact exists, is current-run scoped, and is absent
after teardown while the evidence ledger retains only safe metadata.