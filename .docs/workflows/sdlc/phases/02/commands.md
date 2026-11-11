# Phase 2 Lifecycle-Native Command Contracts

## Design rules
Commands are contributed by `modules/sdlc/`, use closed normalized schemas, support JSON/human/command-file/dry-run where meaningful, and delegate writes to public generic core façades. Generic `add`, `relate`, and assertion APIs remain valid but the SDLC vocabulary guides agents toward safe lifecycle intent.

## Snapshot and Git
| Command | Purpose |
|---|---|
| `sdlc snapshot capture [path]` | Capture clean/dirty single-repository code/config/toolchain state; options explicitly include untracked content policy and allow-listed config/env inputs |
| `sdlc snapshot show <id>` | Show canonical manifest, completeness, redactions, and provenance |
| `sdlc snapshot verify <id> [path]` | Recompute available inputs without mutation |
| `sdlc git observe <repository> --ref ...` | Append exact ref→OID observation |
| `sdlc git ingest-commit <repository> <oid>` | Persist selective immutable commit projection |

## Execution, test, build, and review
| Command | Purpose |
|---|---|
| `sdlc run ingest` | Ingest normalized run plus one/many result documents against an existing snapshot |
| `sdlc test record` | Convenience ingestion of a caller-observed test result for a declared test case/script; it never executes a subprocess |
| `sdlc build record` | Same caller-observed generic run model with build-kind module schema; it never executes a subprocess or promotes a mutable build entity by implication |
| `sdlc review ingest` | Ingest review round with embedded structured findings/disposition against exact snapshot; optional separate evidence envelopes remain `evidence` records |
| `sdlc evidence attest` | Ingest externally produced attestation/digest/signature metadata |
| `sdlc evidence verify <id>` | Verify an evidence envelope and append/report a distinct immutable verification observation per contract |
| `sdlc evidence show <anchor>` | Report eligible/stale/contradictory/associated/missing evidence with exact chain |
| `sdlc trace <anchor>` | Bounded deterministic lifecycle trace from intent through work/artifact/test/run/review evidence |
| `sdlc gate check <gate> <anchor>` | Read-only lifecycle-policy evaluation for `design-approve`, `test-plan-approve`, `implementation-start`, `evidence-attest`, `review-approve`, or `work-complete` |

`sdlc gate check` requires actor kind/ID, declared authority, correlation/source
invocation ID, an explicit current-or-exact anchor scope, and deterministic traversal
bounds. Its JSON result separates `allowed`, `blocked`, and `warning` collections with
stable reason codes and exact IDs/versions. It never creates approval, completion,
attestation, evidence, or any other durable state.

## Planning and implementation convenience
Lifecycle noun commands may combine frequently co-created artifacts:
- `sdlc requirement plan`: requirement plus optional decision, work items, test cases, and direct design links.
- `sdlc change plan`: change request, affected requirements/work/artifacts, implementation/test plan.
- `sdlc work implement`: create/update work and code-artifact traceability, never a passing evidence claim.
- `sdlc validation plan`: test cases + `validates` links for acceptance criteria.
- `sdlc clarify ask`: create one versioned clarification request with one or more
  stable questions, rationale/options, affected refs, assumptions, and explicit gates
  blocked by required unanswered questions.
- `sdlc clarify list [anchor]`: list open/partial requests globally or for an affected
  lifecycle artifact, with stable request/question IDs and no inferred answers.
- `sdlc clarify show <request-id>`: return full versioned question/answer history and
  linked artifacts.
- `sdlc clarify answer <request-id>`: answer one or more questions by stable question
  ID, record answering actor, optionally create/link answer-bearing requirement or
  decision artifacts in the same mutation plan, and produce a successor request version.
- `sdlc clarify cancel|reopen <request-id>`: explicitly change unresolved disposition
  through another version; never delete question history.

Each accepts an inline closed object or command-file document, emits a deterministic plan under `--dry-run`, and commits through `MutationPlanService`. Generated artifacts are individually addressable/versioned; the convenience command is not a hidden aggregate blob.

Planning commands may accept a `clarifications` array and create the relevant plan
artifacts plus one linked `clarification-request` atomically. This is the preferred
agent workflow when a partial design is useful but unresolved user input must remain
visible. The receipt separates created facts, explicit assumptions, and unanswered
questions; it never represents a proposed/default choice as the user's answer.

## Agent-oriented inputs
Every mutation supports explicit `--actor-kind human|agent|service`, `--actor-id`, correlation/source invocation IDs, and machine-readable provenance. CI ingestion supports normalized stdin/file input and source authority/idempotency keys; secrets and raw environment dumps are rejected.

## Output contract
Compound receipts include plan/correlation ID, created/unchanged records and assertions, exact versions, snapshot digest, applicability decisions/warnings, external-execution status, and rollback/non-persistence state. Human output must not say “verified,” “approved,” or “proof” unless the corresponding state is eligible/verified.

## Help and compatibility
Every nested family/subcommand has help and introspection schemas. Command-file execution uses the same loaded registry/context. Dry-run capture may inspect local state but performs no database write or external test/build execution; `test record --dry-run` reports intended argv and capture/ingestion plan only.

`test record` and `build record` do not execute a subprocess. They either ingest a caller-observed result or return `executed-not-recorded` (without persistence) when an external execution completed but its record was not durable; that state is explicitly retryable and is never presented as an observed passing result.
