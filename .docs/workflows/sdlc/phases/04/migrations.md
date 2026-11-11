# Phase 04 `WorkspaceSnapshot` Migration Disposition

## Confirmed current migration tail

Per `reconciliation-ledger.md`'s "Migration inventory" row and the actual
`src/core/storage/postgres/migrationInventory.ts`, `POSTGRES_MIGRATION_INVENTORY`'s
current tail at the time this step reconciled its design is:

```text
'032_namespace_temporal_force_purge.sql',
'033_cross_namespace_assertions.sql',
```

`033_cross_namespace_assertions.sql` (added by P4-04) is the newest applied migration.
Any future Phase 04 migration must be appended after it and must never renumber or edit
an existing entry.

## Disposition for this step: no new migration

`WorkspaceSnapshot` requires **no new PostgreSQL migration**. It persists as an
ordinary `logical_records`/`record_versions` row through the existing generic
`RecordService`/record-writer port — exactly the same storage path Phase 02 already
uses for `code-snapshot`, which added zero SDLC-specific core tables. This follows both:

- Phase 02's [`persistence.md`](../02/persistence.md) rule that "domain identity
  uniqueness that cannot be expressed by generic logical IDs ... is validated by SDLC
  validators and indexed only through a generic module-owned identity projection
  contract **if one is introduced**" — no such generic contract is introduced by this
  step because the digest-derived logical ID (`workspace-snapshot_<canonicalDigest>`)
  already gives PostgreSQL's existing unique logical-ID constraint the uniqueness
  guarantee needed, identically to `code-snapshot`'s `snapshot_<canonicalDigest>`.
- `.cline/skills/process/SKILL.md` §9 (module database boundary): a module never owns,
  requires, or ships PostgreSQL DDL; loading/installing/upgrading the `sdlc` module must
  never require a database schema change.

If a future step's fixture proves a genuine need for a dedicated lookup/index beyond
logical-ID equality (for example, efficient reverse lookup of every workspace snapshot
that references a given repository), that capability must be delivered as a **core**,
domain-neutral, numbered migration usable by any module — not module-private DDL — with
its own migration-inventory and backward-compatibility evidence, per SKILL.md §9's
closing rule. No such need is proven by this step's fixture (three repositories, one
dirty, one fail-closed case), so none is added here.

## Compatibility

Existing single-repository `Snapshot` capture, verification, and dirty/clean semantics
(Phase 02) are unchanged: this step adds no migration that touches
`logical_records`/`record_versions`/any existing table's shape, and the composition
adapter never bypasses or duplicates the Phase 02 `SdlcSnapshotCaptureProvider`
adapter or `SnapshotCaptureService`/`SnapshotVerificationService` contracts.
