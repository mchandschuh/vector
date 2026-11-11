# Phase 04 Decision Register

P4-D1 through P4-D6 were adopted by
[D11](../../../../decisions.md#d11--phase-4-cross-repository-operation-is-qualified-policy-gated-and-disclosure-safe)
on 2026-09-10, following the pattern of
[D9](../../../../decisions.md#d9--phase-2-evidence-is-exact-append-only-and-module-owned)
and [D10](../../../../decisions.md#d10--phase-3-temporal-correctness-is-generic-bitemporal-and-fail-closed).
The decision-adoption registry mapping each `P4-D` ID to its owner, constraints,
affected routes, and authoritative document is in
[decision-adoption.json](./decision-adoption.json). Runtime behavior remains pending
until each decision's owning Phase 04 item has implemented and proven the relevant
contract.

## Adoption rule

The interfaces described here are the intended core boundary, not a license to
change existing Phase 01–03 behavior. Every adopted decision must preserve namespace
logical-isolation as already implemented (`decisions.md` D8: namespace installation
does not prohibit cross-namespace relationships) while adding an explicit
authorization layer on top of it, and must be reviewed against the actual public
contracts named in [reconciliation-ledger.md](./reconciliation-ledger.md) before code
is written.

## P4-D1 — Cross-namespace references are always qualified

- **Decision:** A public cross-namespace reference is always a `QualifiedLogicalRef`
  (`namespace`, `logicalId`, optional `versionId`). A bare local ID is accepted only
  as same-namespace shorthand and is never resolved across a namespace boundary.
- **Rationale:** D8 already established that namespace installation does not
  prohibit cross-namespace relationships, but it did not define how a cross-namespace
  endpoint is identified. Without a mandatory qualified form, cross-namespace intent
  is ambiguous and cannot be authorized, audited, or disclosed correctly.
- **Required evidence:** a synthetic non-SDLC module fixture proving a bare ID is
  rejected as a cross-namespace endpoint while a qualified ref of the same logical ID
  is accepted; static scan proving no core code infers namespace from context.

## P4-D2 — Cross-namespace policy evaluation is generic core behavior

- **Decision:** Core owns a `CrossNamespacePolicy` evaluation seam
  (`canCreate`/`canTraverse`) invoked with both endpoint namespaces' loaded applicable
  modules. A relationship-type definition declares whether cross-namespace use is
  permitted for that predicate; core enforces the declaration and rejects any
  cross-namespace write or traversal that a module's policy or the definition does
  not explicitly permit.
- **Rationale:** Mirrors P3-D1 (core owns carry-policy execution): giving each module
  a bespoke authorization implementation would create divergent atomicity, disclosure,
  and fail-closed behavior. A single generic seam keeps authorization auditable and
  portable to a non-SDLC module.
- **Required evidence:** synthetic-module conformance test proving `canCreate`/
  `canTraverse` are invoked for both endpoints; static scan proving no module-specific
  branch exists in the core evaluation seam.

## P4-D3 — Cross-namespace links are assertions, not direct edges

- **Decision:** A cross-namespace relationship is always created as an explicit,
  authority-bearing relationship assertion (per Phase 02/03 assertion mechanics),
  never as a same-namespace-style incidental direct edge. Creation happens inside one
  transaction: qualified endpoints resolve, both namespace policies are evaluated,
  the definition's cross-namespace permission is checked, then the assertion is
  written with explicit provenance.
- **Rationale:** Direct edges in Phase 01 assume same-namespace endpoint provenance
  and lock ordering. Reusing that model across namespaces would hide authorization
  and provenance inside an implicit local write path.
- **Required evidence:** integration test proving atomic rollback when either
  namespace's policy or the definition rejects the pair, with no partial assertion or
  endpoint-resolution side effect persisted.

## P4-D4 — Workspace snapshots generalize single-repository capture

- **Decision:** `WorkspaceSnapshot` binds one or more immutable per-repository
  snapshots (each reusing Phase 02's single-repository `Snapshot` capture contract)
  plus workspace-level dirty/configuration/toolchain data. A `WorkspaceSnapshot` is
  valid only when every participating repository's snapshot is itself valid per
  Phase 02 rules; it does not introduce a second, weaker capture path.
- **Rationale:** Phase 02 already solved clean/dirty single-repository capture
  correctly (`snapshot-model.md`); Phase 04 must compose it, not duplicate or relax
  it, to avoid two divergent snapshot-integrity implementations.
- **Required evidence:** fixture proving a three-repository `WorkspaceSnapshot`
  (service, UI, shared library) reproduces each repository's exact revision/digest,
  including at least one dirty repository, and that an invalid per-repository
  snapshot fails the whole workspace snapshot closed.

## P4-D5 — Authorization gates disclosure before graph or semantic expansion

- **Decision:** Existence, type, and title disclosure for a cross-namespace endpoint
  is restricted by the same `CrossNamespacePolicy.canTraverse` decision before any
  graph or semantic expansion runs. An unauthorized traversal returns a structured
  "denied" status; an unavailable (missing/expired/unreachable) namespace returns a
  structured "unavailable" status. Neither status is a false absence, and neither
  silently disappears from a result set.
- **Rationale:** The deep-research phase-transition gate for Phase 4 → 5 requires
  "cross-namespace identity and authorization are correct under partial failure."
  Silent omission is indistinguishable from absence and would violate that gate before
  Phase 5 even starts.
- **Required evidence:** fixture proving denied, unavailable, and present results are
  distinguishable in the same query response and that a denied/unavailable entry
  never carries content fields beyond its status envelope.

## P4-D6 — Proxy/alias merges are auditable, never automatic

- **Decision:** A duplicated shared-library or component proxy (the same external
  dependency represented by more than one local record) is detected deterministically
  but is only merged through an explicit, auditable operation with before/after
  identity and a recorded actor. No automatic silent merge or delete is permitted.
- **Rationale:** Silent merges would rewrite existing relationship endpoints and
  evidence bindings, which conflicts with Phase 02's append-only evidence guarantee
  and Phase 03's immutable historical policy snapshot guarantee.
- **Required evidence:** fixture proving duplicate-proxy detection is reported as an
  audit finding, that no merge occurs without an explicit reconciliation command, and
  that a completed merge is itself an auditable, attributed record.

## Open questions retained

- Final grammar for declaring a relationship-type definition's cross-namespace
  permission (allow-list of namespace pairs vs. a boolean plus policy delegation).
- Whether `WorkspaceSnapshot` requires all participating repositories to be captured
  in one atomic operation, or may accumulate per-repository captures over a bounded
  window.
- Retention/compaction policy for denied/unavailable traversal audit records.
- Whether release/deployment manifest ingestion is SDLC-module-owned end-to-end or
  requires a generic core ingestion façade analogous to Phase 02 run/result ingestion.
