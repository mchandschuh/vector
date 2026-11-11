# Phase 2 Code Snapshot Model

## Scope
Phase 2 supports an immutable **single-repository** code snapshot. Phase 4 generalizes this to a multi-repository workspace snapshot. Git is authoritative; Vector stores selected projections and reproducibility metadata, not a mutable duplicate repository graph.

## Required repository capture
- repository logical/version identity and canonical authority/remotes;
- object format and full base commit OID;
- committed tree OID and parent OIDs through a Git commit projection;
- index tree OID when different;
- canonical patch digest for tracked staged/unstaged changes;
- untracked manifest/content digests when explicitly included;
- submodule gitlink OIDs present in the repository snapshot;
- sparse/shallow/partial-clone limitations;
- clean/dirty classification derived from captured fields, never supplied by caller alone.

## Material execution context
Capture digests/identities, not secrets or unrestricted environment dumps:
- dependency lockfiles and declared package-manager version;
- configuration profile/files selected by allow-list;
- toolchain/runtime/compiler versions;
- container/image digest when available;
- allowed environment variable **names and normalized values/digests** according to policy;
- service/dependency version manifest when supplied;
- capture tool/module version, actor, timestamp, cwd-relative repository locator;
- explicit omissions and completeness limitations.

## Determinism
Canonical serialization, path normalization, byte ordering, line-ending policy, and hash algorithm/version are specified and test-vector backed. Snapshot identity derives from canonical payload digest; timestamps, actor, and machine-local paths are provenance but do not alter content identity unless policy says they are execution inputs.

### Canonical payload v1

`modules/sdlc/src/SnapshotCanonicalizer.ts` owns the v1 serializer. It creates a
UTF-8 SHA-256 digest of a recursively key-sorted JSON payload containing exactly
`formatVersion: 1`, `algorithm: "sha256"`, repository authority/object-format/full
base OID, completeness, sorted unique exclusions, and components sorted by their
unique kind. Each component contributes kind, lowercase 64-hex digest, availability,
and (where capture retains it) normalized selected value. Object keys use lexical
order; arrays retain declared semantic order; `\r\n` and `\r` in retained text become
`\n`; non-finite numbers and duplicate component kinds are rejected. Actor, capture
time, host, and absolute/cwd-local paths are provenance and excluded from identity.

The v1 vectors cover clean and dirty states plus index, tracked patch, optional
untracked manifest, submodule, configuration, lockfile, toolchain, image, allowed
environment, and limitations inputs. Any selected input digest change must produce a
new snapshot identity. A serializer change requires a new format version and vectors;
it must never silently reinterpret a v1 digest.

## Privacy and security
Secret-like names are denied by default; raw values are never emitted to stdout/stderr/records. File capture uses explicit include/exclude policy, rejects paths outside repository root, and does not follow escaping symlinks. Untracked content inclusion is opt-in; default is a sorted path/size/digest manifest. Capture diagnostics redact remotes containing credentials and command environment.

### Capture adapter boundary

`modules/sdlc/src/GitWorktreeCaptureProvider.ts` is the module-owned Git adapter.
It resolves both configured trusted root and requested worktree, rejects containment
escapes before invoking Git, and uses `execFile('git', args)` with a fixed minimal
environment—not a shell. Calls are constrained to ten seconds and a one-megabyte
output limit. The adapter records HEAD/tree/index/combined tracked-patch identities
and redacts user-info in remote diagnostics. Any path selected by a later capture
policy is containment-checked and an escaping symlink is rejected. The next capture
service owns untracked/configuration selection, two-read race checks, persistence,
and verification orchestration.

## Verification
`snapshot verify` recomputes local available inputs and returns `verified|mismatch|incomplete|unavailable` per component. It never rewrites the snapshot. A clean snapshot may be compared to its commit/tree; dirty snapshots require all included patch/index/untracked digests. Missing repositories or retained raw artifacts produce explicit incomplete status.

## Git complications
- Rebase/cherry-pick/squash create distinct commit OIDs; qualified `derivedFrom` may record provenance but not identity.
- Force-push creates another `ref-observation`; prior observations are immutable.
- Branch/tag names are mutable observations, not snapshot identity.
- Generated files record generated status/source/generator where material.
- File rename/split/merge continuity is evidence-qualified, not inferred from path alone.

### Phase 2 capture handling

The capture command records `HEAD`, tree/index/patch identities and a limitations
component. A shallow repository or configured partial-clone filter yields `partial`
completeness and an explicit exclusion rather than an invented full-history claim.
`git ingest-commit` retains ordered parent OIDs, so merge commits are represented
without collapsing their parent set. Rebase, squash, and cherry-pick remain different
immutable projections because their OIDs differ; optional `derivedFrom` is only
evidence-qualified provenance. `git observe` appends a new ref observation for each
resolution, including force-push rewinds—no mutable ref is treated as snapshot identity.
Generated provenance and rename/split/merge continuity require separately captured
module artifacts/evidence and are never inferred from a path or patch alone.

## Capture idempotency
Capturing identical canonical inputs returns/reuses the same snapshot content identity without fabricating another evidence observation. The command receipt still reports the capture invocation. A changed patch, index, untracked manifest, lockfile, configuration, toolchain, or selected environment input creates a different snapshot.

## Capture race and recovery
Capture is a two-read operation: the adapter records a canonical candidate, then
rechecks every selected mutable input immediately before the mutation plan commits. If
the repository, index, patch, untracked manifest, selected configuration, or declared
environment input changed, it discards the candidate and returns a stable
`SNAPSHOT_INPUT_CHANGED` outcome with no durable snapshot. The caller recaptures from
the new state using a new canonical payload; it must not relabel the earlier candidate
or reuse its digest as the later state. A failed verify/capture retains only redacted
diagnostics, selected-input identities, and any safe retry parameters.
