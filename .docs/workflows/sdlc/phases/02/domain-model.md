# Phase 2 SDLC Domain Model

## Promotion rule
Every promoted definition remains module-owned under `modules/sdlc/schemas/definitions/`, is catalog-selected only after runtime/tests exist, and receives a `phase-2-enabled` status. Existing generic records using reserved names are not retroactively reclassified; migration must explicitly validate/convert or quarantine them.

## Authority and precedence

This document owns Phase 2 vocabulary, identity, cardinality, and graph semantics.
`schemas/README.md` and the module definition artifacts own closed field shapes,
schema/policy IDs, and examples. `validation.md` owns rejection rules and transaction
ordering; `evidence-model.md` owns applicability calculation; `snapshot-model.md` owns
capture/canonicalization; and `commands.md` owns CLI surfaces and receipts. If a
detail conflicts, the specialized document governs its concern, while an ambiguity is
resolved by updating this model and its dependent contract together. None of these
target-state documents overrides installed Phase 1 runtime contracts.

## Records
| Logical type | Identity and role | Mutability model |
|---|---|---|
| `execution-run` | One invocation of a test/build/lint/deploy-check/tool against one exact snapshot | Immutable observation; rerun creates another record |
| `execution-result` | Normalized execution outcome produced by one run; supports pass/fail/skipped/error/unknown and execution diagnostics | Immutable |
| `review` | Review round by actor/agent over one exact snapshot, with disposition and findings | New review round for changed head/snapshot |
| `evidence` | Attestation or externally supplied evidence envelope, issuer, digest/signature/verification state | Immutable; verification updates append another evidence record if facts change |
| `code-snapshot` | Exact single-repository committed/dirty code and material environment/config state | Immutable content-addressed candidate plus stable logical record |
| `git-commit-projection` | Selective projection of a referenced immutable Git commit/tree/parents/signature state | Immutable by repository authority + object format + full OID |
| `ref-observation` | Observation that a mutable branch/tag/PR ref pointed to an OID at an observed time | Append-only observation |
| `clarification-request` | A versioned planning/design request containing one or more stable questions that a human/user must answer, why each answer is needed, and what lifecycle scope it blocks | Normal immutable record versions; answering/reopening creates a successor version and preserves prior questions/answers |

`build`, `release`, `deployment`, `workspace-snapshot`, component/dependency federation remain reserved unless explicitly promoted by the Phase 2 checklist; deployment *configuration context* may be captured as digests without claiming a deployment entity.

## Record contract matrix

All records use closed module-owned JSON Schemas at
`modules/sdlc/schemas/definitions/`; schema/policy logical IDs and positive/negative
examples are release artifacts, not caller-selected metadata. The normal Vector logical
ID remains stable across successor versions. Immutable observation records are never
updated in place; deduplication returns the prior canonical record only where stated.

| Type | Required immutable contract | Identity / deduplication | Exact references |
| --- | --- | --- | --- |
| `execution-run` | kind, source authority/idempotency key, actor/invocation, observed/executed times, command/tool identity, completeness, redacted locators | source authority + idempotency key binds one canonical payload; mismatched retry conflicts | one snapshot; one or more executed tool/test versions |
| `execution-result` | normalized outcome, diagnostics/counts, exit/signal, summary, artifact locator/digest/retention, declared coverage | run producer + canonical normalized result ordinal/digest; reruns create a new run/result chain | exactly one producing run |
| `review` | round/external identity, reviewer authority, disposition, embedded findings, reviewed head, completeness | external review identity/round and canonical payload; changed snapshot is another review | one snapshot; one or more reviewed targets |
| `evidence` | issuer/ingester, subject/scope, media type, locator, digest/signature, verification state/tool, retention/redaction | immutable envelope digest plus issuer/format; verification succession is defined below | source run/review where present; exact claim/snapshot scope |
| `code-snapshot` | canonical repository/Git manifest, selected dirty/config/toolchain/environment inputs, exclusions/classification | repository authority + canonical payload digest; identical content reuses the snapshot identity | commit projection and immutable input provenance when present |
| `git-commit-projection` | repository authority, object format, full OID, tree, parents, author/committer, signature state | repository authority + object format + full OID; identical projection reuses identity | immutable parent/tree identities |
| `ref-observation` | repository, ref kind/name, observed OID/time/source, movement classification, completeness | source observation identity/time + canonical payload; observations append and never replace | referenced immutable commit projection when available |
| `clarification-request` | status, request/answer actors, stable questions, assumptions, provenance/template version | normal versioned record; answer/cancel/reopen creates successor version | affected records and optional answer-bearing artifacts |

### Evidence identity and verification succession

An `evidence` record is either an immutable **envelope** or an immutable
**verification observation**, distinguished by required `kind: envelope|verification`.
An envelope's content identity is its canonical media type, issuer identity, digest or
signature material, and declared subject/scope; it never changes after ingestion. A
verification observation has its own logical identity and must `derivedFrom` exactly
one envelope while recording verifier actor/authority, tool/version, time, supported
material, result (`verified|unverified|invalid|unsupported`), and redacted diagnostic
digest/locator.

Verification never creates a successor version of the envelope and never changes its
claimed digest/signature. Repeating the same verifier/tool/input/result may reuse the
same verification observation only under its canonical source idempotency identity;
any different verifier, tool version, material availability, or result appends another
observation. Query-time applicability evaluates the selected or latest observable
verification observation by explicit policy and reports every conflicting/invalid or
unsupported observation; it does not silently overwrite historical status. Use
`evidencedBy` to cite an envelope or an eligible verification observation and
`invalidatedBy` only for a later applicability fact, never as a mutation surrogate.

## Assertions and relationships
| Predicate | Storage | Canonical meaning |
|---|---|---|
| `executes` | asserted | run executes an exact test/script/tool version |
| `executedAgainst` | asserted | run/review evaluated an exact code snapshot |
| `produces` | asserted | run produces an immutable execution result or evidence record; review may produce evidence only |
| `supports` / `contradicts` | asserted | observed result bears on an exact requirement/decision/claim version; applicability must be eligible |
| `evidencedBy` | asserted | consequential assertion or claim cites immutable evidence |
| `reviewOf` | asserted | review applies to exact artifact/change/work version and snapshot |
| `committedIn` | asserted | exact code-artifact version is represented in exact commit projection; never inferred from branch name |
| `modifies` | direct or asserted per reviewed policy | work/change affects exact code-artifact version; proof claims require assertion |
| `derivedFrom` | asserted | snapshot/result/artifact derives from exact immutable inputs |
| `invalidatedBy` | asserted | evidence/review applicability is invalidated by a later exact observation |
| `justifiedBy`, `supersedes` | asserted | consequential rationale/replacement claims; no Phase 2 mutation lifecycle beyond append-only assertions |
| `clarifies` | direct | clarification request identifies the exact requirement, decision, change request, work item, test case, artifact, snapshot, or other record whose ambiguity it addresses |
| `resolvedBy` | direct | clarification request is resolved by a versioned decision, requirement, external reference, or other explicit answer-bearing artifact; it does not erase inline answer history |

`validates` remains **test design intent** (test-case → requirement). It never means a test passed. Passing/failing observations are represented by run/result plus `supports`/`contradicts` assertions.

## Relationship-policy contract

This matrix is the normative Phase 2 policy inventory. `Record version` means an
endpoint captured as namespace, logical ID, and immutable record ID. `Same namespace`
is mandatory for every asserted relationship in Phase 2. `One` means exactly one edge
for the named role; `many` allows repeated immutable observations only when their
canonical payload or source idempotency identity differs. The schema/policy artifacts
must encode these rules and assign the indicated `semanticFamily`; no command may
weaken them.

| Predicate | Storage / category / family | Allowed source → target | Cardinality and duplicate rule | Consequential-policy rule |
| --- | --- | --- | --- | --- |
| `executes` | asserted / evidentiary / `sdlc.execution` | `execution-run` → versioned test case, script, build tool, or external tool record | Each run has one or more targets; duplicate exact target/version is rejected | Target version and command/tool identity must agree with the run payload |
| `executedAgainst` | asserted / evidentiary / `sdlc.execution` | `execution-run` or `review` → `code-snapshot` | Exactly one per run and review; duplicate or replacement is rejected | Snapshot must be exact and immutable |
| `produces` | asserted / evidentiary / `sdlc.execution` | `execution-run` → `execution-result` or `evidence`; `review` → `evidence` only | Each `execution-result` has exactly one run producer; each evidence record has exactly one run or review producer; duplicate exact pair is rejected | Producer/outcome payload compatibility is validated |
| `supports`, `contradicts` | asserted / evidentiary / `sdlc.validation` | `execution-result` or `evidence` → exact requirement, decision, or claim version | Many per source/target only when declared scope differs; identical canonical scope is rejected | Requires the applicability evaluator and exact scope/authority/outcome evidence |
| `evidencedBy` | asserted / evidentiary / `sdlc.validation` | consequential assertion or claim record → `evidence` | Many evidence items allowed; same exact evidence/role is rejected | Never upgrades an unverified item to proof |
| `reviewOf` | asserted / evidentiary / `sdlc.review` | `review` → requirement, decision, work, change, artifact, or external-reference version | One or more targets per review; duplicate exact target is rejected | Review remains scoped to its captured snapshot |
| `committedIn` | asserted / evidentiary / `sdlc.git` | exact code-artifact version → `git-commit-projection` | Many commit projections allowed; duplicate exact pair is rejected | Requires immutable commit authority/OID and artifact-locator evidence |
| `modifies` | direct / logical / `sdlc.implementation` | work or change → code-artifact version | Many targets; duplicate exact direct edge is rejected | Traceability only; it is not execution or proof evidence |
| `derivedFrom` | asserted / evidentiary / `sdlc.provenance` | snapshot, result, evidence, artifact, or Git projection → immutable input/provenance record | Many inputs allowed; duplicate exact pair/role is rejected | Must state derivation role; never implies identity or currentness |
| `invalidatedBy` | asserted / evidentiary / `sdlc.validation` | evidence, review, or consequential assertion → later exact observation/evidence | Many invalidating observations allowed; duplicate exact pair/reason is rejected | Adds an immutable applicability fact; does not close, delete, or mutate its source |
| `justifiedBy`, `supersedes` | asserted / logical / `sdlc.rationale` | decision, requirement, change, work, or claim version → rationale/replacement version | Many `justifiedBy`; at most one identical `supersedes` pair | Neither performs Phase 3 correction, closure, or carry-forward |
| `clarifies` | direct / logical / `sdlc.clarification` | `clarification-request` → affected allowed lifecycle record version | One or more targets; duplicate exact edge is rejected | Required questions must have affected references; link does not answer a question |
| `resolvedBy` | direct / logical / `sdlc.clarification` | `clarification-request` → decision, requirement, external reference, or answer-bearing record version | Many targets allowed; duplicate exact edge is rejected | Request/question state remains authoritative; a link alone does not resolve all questions |

`modifies` is deliberately a direct traceability policy in Phase 2. The relationship
definition artifacts must retain its direct storage mode; it cannot be authored as an
assertion or cited as proof of a code change's execution, review, or acceptance.

### Producer partition

`execution-result` is exclusively the normalized outcome of an `execution-run`.
It has exactly one incoming `produces` assertion from that run and never from a review.
Its findings describe execution diagnostics only. A `review` owns its structured
findings and disposition in its immutable payload; review findings are not
`execution-result` records in Phase 2. A review may instead `produces` an `evidence`
record when it ingests a separate immutable attestation or externally supplied evidence
envelope. This partition prevents review disposition from being treated as a test/tool
outcome while preserving exact review evidence provenance.

### Consequential assertion scope

Every `supports` or `contradicts` assertion carries a closed canonical scope object:
exact target criterion/claim IDs, source result/evidence ID, executed tool/test version
and selector where applicable, one snapshot ID/digest, artifact locator or repository
OID scope, platform/configuration profile digest, declared coverage/exclusions, outcome,
and issuer/verifier authority. The canonical scope digest participates in duplicate
detection. An omitted field is an explicit unknown or exclusion, not permission to
generalize. `supports` additionally requires a policy-eligible outcome and verification
state; `contradicts` requires an explicit failure/contradiction policy. The evaluator
returns `associated`, `stale`, `inapplicable`, or `unverifiable` instead of widening
partial scope to whole-requirement fulfillment.

## Identity and cardinality
- Every asserted endpoint stores namespace, logical ID, and exact record ID.
- A run has exactly one `executedAgainst` snapshot and at least one `executes` target; it may produce many results.
- A result is produced by exactly one run; a review's findings/disposition are embedded
  in that review, and separately ingested review evidence has exactly one review producer.
- A review has exactly one reviewed snapshot; review of multiple artifacts uses multiple exact `reviewOf` assertions.
- A snapshot can be reused by many runs but is never silently updated.
- An evidence envelope may be cited by many assertions; each verification observation
  derives from exactly one envelope, while an envelope may have many observations.
- A commit projection may support many snapshots/artifacts and a ref observation may
  name at most one observed OID; a mutable ref may have many append-only observations.
- A clarification request has one or more questions and one or more `clarifies` links;
  each `resolvedBy` link is supplementary evidence, never a substitute for question state.
- `invalidatedBy` has one source and one later observation target per assertion; many
  independent invalidations may coexist without ordering or closing the source.
- Confidence is not proof. It is bounded metadata interpreted with source authority and applicability state.

### Snapshot identity and capture provenance

The `code-snapshot` logical identity is derived from repository authority plus the
versioned canonical manifest digest described in [snapshot-model.md](./snapshot-model.md).
That manifest includes the selected commit/tree/index/patch/untracked/config/toolchain/
environment inputs and explicit omissions, but excludes capture timestamp, actor, and
machine-local path except when policy declares them execution inputs. Equal canonical
inputs therefore reuse one immutable snapshot record; any selected material difference
creates a different snapshot. Each capture invocation remains receipt provenance
(actor, correlation ID, tool version, observed time, reuse/new result) and is not a
new snapshot or evidence observation. A snapshot's `derivedFrom` commit projection is
provenance only: dirty snapshots never acquire base-commit identity or proof scope.

### Git projection and ref bindings

A `code-snapshot` may `derivedFrom` its exact `git-commit-projection`; this link is
required for a clean committed snapshot and optional-but-reported for a dirty or
incomplete capture. A `ref-observation` may `derivedFrom` the immutable commit
projection for its observed OID when that projection is available. No snapshot,
execution, review, or proof assertion may use a branch, tag, pull-request name, or
`ref-observation` as its identity anchor. Ref movement only supplies a later immutable
observation used to report staleness or trigger recapture/review.

## Clarification-request contract

A request groups questions that are raised together during one planning/design
checkpoint, while each question remains addressable through a stable `questionId`.
Its payload contains:

- `status`: `open | partially-answered | answered | cancelled`;
- `requestedBy` actor (normally an agent) and intended `answerFrom` actor/role;
- `questions[]`: stable ID, question text, rationale, `required` flag, answer format
  (`free-text | single-choice | multiple-choice | boolean | reference`), optional
  choices/default, affected refs, lifecycle gates blocked, and optional due/priority;
- for answered questions: answer value, answering actor, answered timestamp, and
  optional answer-bearing record/external-reference IDs;
- explicit assumptions the agent will use if a non-required question remains open;
- correlation/source invocation and module/template version.

Question text and an existing answer are never overwritten in place. An answer command
creates the next record version, preserving all prior question/answer states. A changed
question receives a new question ID or explicit replacement metadata; it cannot make a
prior answer appear to answer different wording. Cancelling is distinct from answering.

Open required questions may block only their declared explicit gates (for example
`design-approve`, `implementation-start`, `test-plan-approve`, or `work-complete`).
They remain warnings during ordinary graph construction. Answers are user statements,
not automatically decisions, requirements, approvals, or evidence; the agent creates
or links those artifacts explicitly when appropriate.

## Lifecycle states
These enums are closed module-schema values, not core enums. `execution-run` uses
`running|completed|cancelled|unknown` only to describe invocation completion;
`execution-result.outcome` uses `passed|failed|skipped|error|cancelled|unknown` for
the observed normalized outcome. `review.disposition` uses
`approved|changes-requested|commented|rejected|unknown`; approval applies only to the
captured snapshot. Each embedded review finding has a stable finding ID, severity, and
`open|resolved|waived|unknown` status; a resolution requires its recorded revalidation
evidence and does not mutate a prior review. Evidence verification observations use
`verified|unverified|invalid|unsupported`; snapshot verification results use
`verified|mismatch|incomplete|unavailable`. Clarification request status is derived as
defined below, while each question uses `open|answered|cancelled`. No value in this
table implies proof without the applicability and authority rules.

## Agent provenance
Every compound workflow records actor kind/id, invocation correlation ID, capture/ingestion tool version, source (local/CI/external), observed/executed timestamps, command identity, and declared completeness. An agent may author facts, but authority and verification remain explicit; agent output is never upgraded to human approval or cryptographic attestation.

## Implementation traceability

Before a promoted contract receives `phase-2-enabled`, its row must have a module-owned
schema/policy artifact, validator, command surface where applicable, audit owner, and
fixture coverage. This is a compact implementation map; the Phase 2 todo remains the
authoritative completion ledger.

| Contract group | Primary implementation surfaces | Audit / proof basis |
| --- | --- | --- |
| run, result, `executes`/`executedAgainst`/`produces` | schemas; `sdlc run ingest`, test/build record; SDLC validators | `sdlc.run.snapshot-required`, `sdlc.result.producer`; run/result gold fixture |
| snapshot, commit projection, ref observation | snapshot/Git schemas and capture/verify/observe commands | `sdlc.snapshot.integrity`, `sdlc.snapshot.dirty-scope`; clean/dirty Git fixtures |
| evidence, scope, `supports`/`contradicts`/`evidencedBy`/`invalidatedBy` | evidence schemas, attest/verify/show commands, applicability evaluator | `sdlc.evidence.applicability`, stale/conflict/unverified rules; gold evidence fixture |
| review, `reviewOf` | review schema and ingest command; review validator | `sdlc.review.invalidated`; changed-head and finding-revalidation fixtures |
| clarification request, `clarifies`/`resolvedBy` | clarification schema and ask/list/show/answer/cancel/reopen commands | clarification integrity/open-required/orphan/assumption/authority rules |
| `modifies`, `committedIn`, `derivedFrom`, `justifiedBy`, `supersedes` | module relationship-policy artifacts and generic direct/assertion façades | policy validation plus Phase 2 relationship/portability integration coverage |
