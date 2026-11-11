# Phase 04 `WorkspaceSnapshot` Persistence and Migration Design

## Reconciliation

This document reconciles `WorkspaceSnapshot` persistence against the actual current
seams before any code is written, per `reconciliation-ledger.md`'s "Single-repository
snapshot capture" row: `SdlcSnapshotCaptureProvider` / `SnapshotCaptureService`
(`modules/sdlc/src/`, module-private collaborator) and Phase 02's
[`snapshot-model.md`](../02/snapshot-model.md). It also reconciles against the
already-drafted `future-reserved` schema
`modules/sdlc/schemas/definitions/records/sdlc-record-workspace-snapshot.definition.json`
(`schema_sdlc_workspace_snapshot`, target logical type `workspace-snapshot`), which this
step does not redefine — only implements a composition adapter that can populate its
payload shape.

## Module database boundary (binding constraint)

Per `.cline/skills/process/SKILL.md` §9, a module never owns, requires, or ships
PostgreSQL DDL. `WorkspaceSnapshot` therefore persists through the same generic
`logical_records`/`record_versions` tables and `RecordService`/record-writer port
already used by Phase 02's `code-snapshot` record — **no new table, index, or
migration is added by this step.** See [migrations.md](./migrations.md) for the
confirmed current migration tail and the explicit "no new migration" disposition.

## Storage shape

`WorkspaceSnapshot` is an ordinary immutable versioned record:

- `logicalType`: `workspace-snapshot` (matches the existing schema's
  `targetLogicalType`).
- `logicalId`: `workspace-snapshot_<canonicalDigest>`, mirroring Phase 02's
  `snapshot_<canonicalDigest>` convention for `code-snapshot` — content identity is the
  logical ID, not a caller-supplied name.
- `payload.capturedAt`: UTC instant the composition ran.
- `payload.repositories`: non-empty array of `repositoryRevision` values (per
  `modules/core/schemas/common-types/core-common-types.schema.json`): namespace-qualified
  `repository` ref, `objectFormat`, `oid` (the per-repository snapshot's verified base
  commit OID), `dirtyState`, and `dirtyDigest` when dirty. Each entry is the exact,
  already-Phase-02-verified state of one participating repository — this document does
  not introduce a second, weaker capture path for any of these fields.
- `payload.canonicalDigest`: `{ algorithm: 'sha256', value }` — the workspace-level
  canonical digest computed by `WorkspaceSnapshotCanonicalizer` (see
  `modules/sdlc/src/WorkspaceSnapshotCanonicalizer.ts`) over the sorted repository
  revisions plus workspace-level dirty/configuration/toolchain inputs. Any change to any
  one participating repository's captured identity, or to a workspace-level input,
  changes this digest.

## Composition and verification-gating rule (P4-D4)

`WorkspaceSnapshotCompositionService.compose(...)` accepts one already-captured
candidate per participating repository (each candidate is the result of a prior Phase
02 `SnapshotCaptureService.capture()` call performed by the caller) and, for every
candidate, invokes the Phase 02 `SnapshotVerificationService`-shaped `verify()` port
*before persisting anything*:

1. Verify every repository. If any verification result is not `verified` (i.e.
   `mismatch`, `unavailable`, or an equivalent Phase 02 incomplete/failed outcome), the
   whole composition fails closed: it returns a structured
   `WORKSPACE_SNAPSHOT_REPOSITORY_INVALID` result naming the failing repository and
   **does not call the record writer at all.** There is no multi-step write to roll
   back — the entire "no partial persistence" guarantee reduces to "the writer's
   `create` is never invoked" when any repository fails, which is structurally
   enforced by ordering (all verifications complete before the single write) rather
   than by a database transaction.
2. Only once every repository verifies does the service build the canonical
   `repositories[]` array, compute the canonical digest, and perform exactly one
   `records.create` call — mirroring the existing `code-snapshot` reuse/conflict
   handling in `SnapshotCommands.mjs`: an existing record at the same digest-derived
   logical ID with a matching digest is reused (`status: 'reused'`, no write); a
   mismatched existing record at that logical ID is a `WORKSPACE_SNAPSHOT_IDENTITY_CONFLICT`
   (no write); otherwise the workspace record is created.

This preserves Phase 02's single-repository capture/verification behavior unchanged:
the composition adapter is a pure consumer of the existing `verify()` contract and
never re-implements Git/worktree capture or relaxes any per-repository check.

## Determinism

`WorkspaceSnapshotCanonicalizer` follows Phase 02's `SnapshotCanonicalizer` conventions
exactly: recursive lexical-key-ordered JSON, `\r\n`/`\r` normalized to `\n`, rejection of
non-finite numbers, and rejection of ambiguous/duplicate repository identity (by
namespace + logical ID). Reordering the input repository list does not change the
digest; changing any one repository's captured OID, object format, dirty state, or
dirty digest changes the digest.

## Non-goals for this step

No CLI command is added (`sdlc workspace-snapshot capture` remains P4-06 scope); no
promotion of `workspace-snapshot` from `future-reserved` to any `phase-N-enabled`
`installStatus` occurs (matching `domain-model.md`'s promotion rule); no shared-library
impact query is added (P4-08).
