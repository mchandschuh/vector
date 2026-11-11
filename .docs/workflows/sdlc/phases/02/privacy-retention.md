# Phase 2 Privacy, Retention, and Source Authority

## Data minimization
Snapshot/run ingestion is allow-list based. By default retain digests,
normalized identity, bounded summaries, and external locators—not source
content, full logs, untracked bytes, or complete environment. Every omission is
explicit in completeness metadata.

## Secrets and paths
Deny secret-like environment/config names and credential-bearing remotes; never
print or persist raw secret values. Durable paths are normalized repository-
relative locators. Machine-absolute paths are diagnostic only and redacted from
portable payloads. Escaping paths and symlinks are rejected.

## Untracked and raw artifacts
Untracked content defaults to sorted path/size/digest metadata; bytes require an
explicit bounded inclusion policy. Raw logs/results normally remain in an
external store with digest, media type, availability, retention deadline, and
redaction class. Disappearance changes availability, not historical identity.

## Authority
Persist source system, external immutable ID, issuer, ingester, actor kind/ID,
capture/import tool/version, and verification authority. Local, CI, and external
identities use configured trust mappings. Unknown authority remains explicit and
cannot satisfy a verified or human-authority gate.

## Redaction incident handling
If capture or ingestion detects prohibited material after collection but before a
durable plan commits, it rejects the plan, clears transient buffers according to the
capture policy, and returns only a safe reason code, category, and remediation path.
It must not echo the value, path fragment, command environment, or a digest that makes
the prohibited material retrievable. If an already retained external artifact is later
reclassified as prohibited, access is revoked through the external store and a redacted
availability finding records the policy action; the Phase 2 record keeps its identity
and never substitutes a fabricated sanitized payload.

## Clarification privacy
Questions/answers may contain product-sensitive context but never credentials or
secrets. Agent choices/defaults are labeled proposals. Answer/cancellation
history is retained as record versions; guarded purge reports linked
requirements, decisions, and work before deletion.

## Retention classes
- Canonical manifests, runs/results/reviews/evidence, assertion provenance, and
  clarification history: retained while referenced.
- Commit/ref projections: retained while referenced by snapshots/assertions.
- External raw artifacts: policy-defined expiry with digest/summary preserved.
- Temporary capture/retry artifacts: short TTL and explicit cleanup.
- Audit fixtures: deterministic teardown.

Retention never silently changes proof eligibility. Missing external material
produces an availability/applicability finding. Generic guarded purge refuses
active dependencies unless an explicit future archival policy permits them.