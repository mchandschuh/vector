# Phase 03 Temporal Command Contracts

## Command boundary

Phase 03 adds **generic `vector` temporal commands** and extends generic record and
relationship reads. They call core temporal façades. SDLC commands may render an SDLC
trace/evidence explanation using the generic result, but may not expose an alternate
mutation engine or bypass the lifecycle service.

All commands use the project success/error envelope, closed normalized schemas,
JSON/human/command-file parity where supported, deterministic ordering, explicit
namespace, bounded result sets, and `--dry-run` for every mutation/rebuild action.
They are proposed contracts: current `vector history` and `vector update` keep their
present non-temporal behavior until routing, option-collision, help, and compatibility
tests prove the adopted extension.

## DTO compatibility table

| Contract field family | JSON output/input | Human output | Command-file input |
| --- | --- | --- | --- |
| Temporal scope | Closed `validAt`, `recordedAt`, consistency, and indeterminate fields | Render resolved cuts and actual consistency | Same closed DTO fields; no CLI-only aliases |
| Exact selector/action | `segmentId`, optional `revisionId`, and a closed action kind | Render exact segment/revision identities | Same closed action object; logical IDs are rejected |
| Plan, receipt, lifecycle event | Full structured result with policy provenance | Render stable IDs/reason codes and receipt summary | Output only; not accepted as mutation input |
| Watermark/projection report | Decimal `sourceSequence`, optional event ID, mismatch arrays | Render numeric watermark, lag, and recovery | Same watermark object for expected/through cuts |
| Error | `{ success: false, action, error }` with a stable generic code | Stable code, message, and recovery hint | Same normalized error after parse/routing |

The checked-in v1 JSON and command schemas implement this field contract. Current CLI
routing remains separately proposed until P3-16.

## Proposed generic command family

| Command | Normalized request | Required result |
| --- | --- | --- |
| `vector update <logical-id> --valid-from <time>` | existing update input + `validFrom?`, explicit relationship actions, actor/correlation, dry-run | record successor plus core `transition` plan/receipt, exact policy sources/decisions, projection watermark |
| `vector history <logical-id> --valid-at <time> [--recorded-at <time>]` | logical ID, temporal scope, bounded versions | resolved versions at temporal cut plus `TemporalQueryReceipt` |
| `vector relationships <logical-id> --valid-at <time> [--recorded-at <time>]` | anchor, temporal scope, consistency, bounds | direct/asserted temporal relationships with exact endpoints, state/support/lineage, watermark |
| `vector temporal relationship close <segment-id>` | exact direct/asserted segment, `validTo`, actor/reason/correlation | append lifecycle receipt; no endpoint rewrite |
| `vector temporal relationship supersede <segment-id>` | exact direct/asserted segment plus closed replacement input | old/new segment lineage and generic validation receipt |
| `vector temporal relationship correct <segment-id>` | exact segment, `--if-revision`, correction fields/reason/actor | prior/next temporal revision IDs, transaction cut, no lost recorded history |
| `vector temporal relationship dispute <segment-id>` | exact direct/asserted segment, dispute reason/actor/evidence refs | appended dispute state/revision, never destructive adjudication |
| `vector temporal diff <from> <to>` | two exact versions or temporal cuts, include relationship flag, bounds | deterministic additions/removals/state/interval changes with source watermark |
| `vector temporal projection rebuild` | namespace, optional core source-sequence watermark, dry-run | rebuild work/receipt, source/result watermark, counts, skipped/failed reasons |
| `vector temporal projection verify` | namespace, optional core source-sequence watermark | canonical-versus-projection report, mismatched IDs, lag, repair guidance |

Final grammar must avoid collision with existing root commands and be proved by nested
help/routing tests. A `temporal` family is proposed here to keep lifecycle operations
clearly generic; implementation may adopt another grammar only with a documented
introspection and compatibility review.

Extending `vector history` and `vector relationships` requires a compatibility matrix:
existing arguments/default ordering remain unchanged when no temporal option appears;
the normalized command request records whether a default current cut was selected; and
new `--valid-at`/`--recorded-at` behavior cannot reinterpret an existing `--version` or
global option. Help and command-file schemas must be generated from the same closed DTO
used by routing, not maintained as separate prose.

## Time and consistency options

| Option | Applies to | Rule |
| --- | --- | --- |
| `--valid-at <RFC3339>` | historical reads/diffs | Required with `--recorded-at`; defaults to current core time only when omitted |
| `--recorded-at <RFC3339>` | historical reads/diffs | Reconstructs belief as of recorded time; omitted means latest recorded knowledge |
| `--consistency projection|canonical` | temporal reads | Default is declared by command; output always reports actual path/watermark |
| `--expected-watermark <source-sequence>` | projection reads | Does not hide lag; returns structured lag/conflict when unavailable |
| `--valid-from <RFC3339>` | record/lifecycle mutation | Validated generic engineering-time input, not a transaction-time override |
| `--include-indeterminate` | canonical historical reads | Returns unknown-valid legacy material separately with reason/provenance; it never joins the matching set |
| `--if-revision <id>` | correction/dispute | Prevents overwriting a newer temporal revision of the exact segment |
| `--if-version <number>` | updates | Preserves existing optimistic concurrency behavior |

Times are absolute RFC3339 UTC values after normalization. `--expected-watermark` is a
core-issued numeric source sequence (optionally rendered with an event ID), not an
opaque ID ordering contract. The command rejects invalid or reversed intervals, a
recorded-time cut before required known transaction history, stale `--if-revision`, and
unsupported cross-namespace scope. Cross-namespace temporal reads/writes remain Phase 04
work.

## Explicit relationship actions

An update accepts a closed list of actions addressed to exact segment IDs:

```text
close | replace | revalidate | dispute
```

Actions state the requested intent; core still checks definition policy, exact current
cut, actor/authority, endpoint/cardinality/cycle constraints, and module validator
violations. An action cannot name a logical ID in place of its source segment, cannot
write a transaction timestamp, and cannot authorize a `never` carry. A new standalone
relationship remains `create` through the ordinary governed relationship/assertion
path and is marked direct rather than inherited.

Every lifecycle mutation receipt includes correlation ID, exact affected segment and
revision IDs, captured definition record/policy digest, resolved valid/recorded cuts,
and source/projection watermark. `--dry-run` returns the same normalized plan and
policy provenance but has no segment, revision, event, idempotency, or projection write.

## Module overlays

`sdlc trace`, `sdlc evidence show`, and `sdlc audit` may accept the generic temporal
scope/result receipt and add module labels, exact applicability reasons, or audit
findings. They cannot:

- create a temporal successor without a core lifecycle receipt;
- claim a pending or inherited relation is eligible evidence;
- omit the generic scope/watermark from a historical display; or
- interpret a changed snapshot/run/review as a basis to carry a `never` relation.

## Error contract

Generic stable errors include:

| Code | Meaning / recovery |
| --- | --- |
| `TEMPORAL_SCOPE_INVALID` | Correct malformed, reversed, or unsupported temporal scope. |
| `TEMPORAL_SEGMENT_NOT_FOUND` | Supply an exact available segment/revision ID. |
| `TEMPORAL_POLICY_REQUIRED` | Upgrade/repair governing definition before transitioning it. |
| `TEMPORAL_NEVER_CARRY` | Do not request/generated inherited successor; create a separately validated direct assertion if permitted. |
| `TEMPORAL_REVALIDATION_REQUIRED` | Supply policy-required revalidation or leave successor pending. |
| `TEMPORAL_CORRECTION_CONFLICT` | Reload exact segment/revision and retry authorized correction. |
| `TEMPORAL_PROJECTION_LAG` | Use canonical consistency or rebuild/await the named watermark. |
| `TEMPORAL_PROJECTION_MISMATCH` | Investigate with canonical report and rebuild; no direct projection repair. |
| `TEMPORAL_REVISION_CONFLICT` | Reload the effective temporal revision and retry the correction/dispute request. |
| `TEMPORAL_VALID_TIME_INDETERMINATE` | Query a known-valid cut, or explicitly request separately labelled indeterminate legacy context. |
| `TEMPORAL_POLICY_PROVENANCE_INVALID` | Repair/quarantine the captured definition source or policy digest; historical replay will not fall back to an active definition. |
| `TEMPORAL_ROUTE_UNAVAILABLE` | Use a temporal-enabled core façade or wait for the route-completion migration; no ungoverned successor was written. |

Module validators return existing structured domain violation envelopes with their
module/rule identity. They do not replace a generic temporal error with domain prose.