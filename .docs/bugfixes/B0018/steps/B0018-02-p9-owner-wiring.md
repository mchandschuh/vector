# B0018-02 — Wire the logger through the P9 requirement-author owner

## Contract

The P9 live owner must create the conversation logger before Cline session creation, pass its
trace sink through the SDK and adapter, and record exact host tool input/result exchanges at the
host boundary. The logger must close in success, timeout, provider failure, and teardown paths.

The existing promotion-safe `safeTrace()`/redacted event log remains separate. The P9 owner must
print or return the private conversation descriptor for operator diagnosis without embedding raw
conversation content in the receipt.

## Evidence

Focused adapter/owner tests prove prompt and host result capture on the first and second proposal
turns. A standalone live P9 run inspects JSONL sequence, rejection feedback, retry behavior, and
failure/cleanup markers.

Fresh run evidence: `targeted-p9-b0018-1790286247-1214519` wrote
`/tmp/targeted-p9-b0018-1790286247-1214519-conversation.jsonl` and its metadata sidecar. The
artifact persisted 54/54 events, including 11 model requests, 10 model tool calls, 10 host tool
calls, 10 host responses, 10 SDK tool responses, exact rejected feedback, and the final manifest
expiry error. The dedicated PostgreSQL container/data directory were absent after teardown.