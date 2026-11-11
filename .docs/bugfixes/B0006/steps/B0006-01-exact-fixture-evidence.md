# B0006-01 — Repair exact C2-H1 fixture evidence

## Contract

Replace the fragile namespace record-count assertion with an exact check over the expected seeded
logical IDs and logical types. Return bounded missing/unexpected/type-mismatch summaries so a failed
step is actionable without exposing record payloads.

## Evidence

- preflight regression checks the exact assertion and bounded diagnostic fields;
- syntax and diff checks pass.

## Status

Proven after two corrective commits. Preflight tests pass. The first fresh audit correctly failed
closed because seed placeholder record IDs were incorrectly compared with persistence-generated
IDs; the second correction used authoritative persisted refs and `RecordService.list()` current
versions. Final fresh audit passed `C2-H1` with six matched IDs/types and bounded framework-record
diagnostics.