# Phase 06 Domain Model and Authority

## Ownership and compatibility

Core and generic Workflow stay domain-neutral. `modules/sdlc/` owns these schemas,
relationship policies, readiness/completion evaluators, context policy, and audits. A module
submits declarative record/relationship/assertion plans through the existing generic
façades; it never receives SQL, a repository, or a transaction handle.

Phase 06 consumes exact Phase 02 records (requirements, decisions, work items, test
cases, clarifications, snapshots, runs, reviews, and evidence). It does not change
their append-only evidence or human-authority semantics. Any new consequential claim
must retain exact endpoint versions and applicable snapshot scope.

The first release is single-namespace and single-repository per planned commit. Every
stored exact reference therefore contains namespace, logical ID, and record ID. A
future cross-namespace planned commit must wait for Phase 04's qualified-reference and
authorization model; a bare external logical ID is never an acceptable shortcut.

## Proposed records

| Logical type | Role | Identity and lifecycle |
| --- | --- | --- |
| `planned-commit` | One intended atomic implementation change, review unit, and rollback boundary for a work item | Normal versioned record; re-scope or policy-relevant change creates a successor |
| `design-brief` | Commit-scoped exploration result: relevant code, choices, target areas, risks, and validation plan | Normal versioned record; exact input refs, query descriptors, source snapshot, and citations are fixed within a version |
| `instruction-pack` | Versioned company/repository/team rule set or agent-role template | Normal versioned record; applicability is explicit, never inferred from title or tags alone |
| `prompt-specification` | Deterministic recipe selecting an execution profile/template, instruction packs, brief, task instructions, and exact references | Normal versioned record; compiler output is a derived context bundle, not a source of truth |
| `execution-policy-profile` | Thresholds, weights, budgets, and mandatory review/authority rules for a repository, branch class, or agent class | Normal versioned record; evaluation records cite its exact version |
| `readiness-evaluation` | Immutable evaluator output for one exact planned-commit version and canonical input set | Immutable observation; cites policy/evaluator version and input digest; a refreshed input creates another observation |
| `chunking-recommendation` | Immutable split, retain, batch, or hold recommendation over exact planned-commit versions | Immutable observation; cites the member versions and combined budget; it never mutates them |
| `planning-review` | Immutable consistency-review observation over a selected planning scope | Immutable observation; stable finding IDs/dispositions live in its payload; a later review does not erase earlier findings |
| `role-run` | Optional immutable durable handoff/proposal observation for one non-dry SDLC role invocation | Canonical actor/source/idempotency identity; it records requested/observed external-effect state but never substitutes for generic Workflow attempt state, a generic command receipt, or Phase 02 evidence |

`pattern` is intentionally not a separate first release record. A pattern can be a
section inside an `instruction-pack` with a stable `ruleId`; it may later be promoted
without changing prompt-specification reference semantics.

A dry-run creates no `role-run`, evaluation, review, or other durable observation. Its
preview is an invocation result only. A non-dry role may persist one `role-run` only
when policy requires durable handoff/proposal provenance; normal generic mutation-plan
receipts remain authoritative for the records and relationships they create.

## Graph topology

```text
change/feature ─addresses/decomposes→ requirement ─constrains→ decision
      └─────────────────────────────→ work item
                                      └─decomposes→ planned commit (1..n)
planned commit ─hasDesign→ design brief ─cites→ requirement/decision/code artifact
planned commit ─governedBy→ policy profile
planned commit ─usesPrompt→ prompt specification ─selects→ instruction pack/rule
planned commit ─blockedBy→ clarification request {questionIds:[...]}
readiness evaluation ─evaluates→ exact planned-commit version
planning review ─reviews→ exact planning-scope artifacts
git-commit projection/snapshot ─realizes→ planned commit
run/review/evidence ─is scoped by→ snapshot and requirement/decision/test versions
```

The shown labels are conceptual. Final relationship names/storage must be introduced
as module-owned definitions. Planning ownership, decomposition, declared context, and
the non-consequential `realizes` trace are direct current-state traceability candidates.
Immutable evaluation/review/provenance claims are asserted candidates and must preserve
exact endpoint versions. `realizes` must not imply that a Git commit meets requirements;
Phase 02 evidence and review policy remain necessary.
The target of a clarification link is the exact Phase 02 `clarification-request` record
version; its relationship metadata or evaluation input names stable nested `questionId`
values. A question is not fabricated as an independent record endpoint.
Likewise, an instruction rule is addressed by its enclosing exact `instruction-pack`
version plus `ruleId`, not by inventing an independent rule record endpoint.

## Planned-commit contract

A closed `planned-commit` payload must include:

- a stable title and the exact parent work-item reference;
- explicit acceptance-criterion and planned-test references;
- declared intended change boundary (components/files may be locators or patterns,
  not a false guarantee of the final diff);
- predecessor planned-commit references and declared rollback boundary;
- an initial validation strategy and required review class;
- repository/branch scope and an execution-policy-profile reference; and
- a finalized execution-package reference or embedded package, including attributed
  planning-time inference where used, required validation checkpoints, and stop contract;
- lifecycle status limited to `draft`, `planned`, `implemented`, `validated`, or
  `superseded`.

The parent work-item and every criterion/test/predecessor reference are exact at the
time of planning. The planned-commit version also declares an explicit update policy:
which changed upstream inputs force a successor, which merely stale the latest
evaluation, and which must be re-approved. It may not silently retarget an existing
commit plan to a successor requirement, decision, or test version.

Readiness is not lifecycle status. It is reported by a cited `readiness-evaluation`
with outcomes such as `auto-dispatch`, `needs-human-question`, `needs-human-approval`,
`needs-more-design`, `needs-smaller-planned-commit`, `stale`, `unverifiable`, or
`blocked`. A lifecycle record cannot be auto-dispatched if its latest applicable
evaluation has a hard blocker, regardless of any confidence score. Generic Workflow
consumes that exact result to form a dispatchable projection; it does not reinterpret
SDLC readiness.

## Authority model

| Action | Permitted actor | Required durable basis |
| --- | --- | --- |
| Propose plan, question, design brief, candidate pattern, score, or prompt recipe | Agent, human, or service per policy | Actor/correlation/source provenance |
| Answer a required business/architecture/pattern question | Human with declared answer authority | Successor clarification version and optional decision link |
| Approve a planning or commit-readiness review | Human authority required by selected policy | Immutable review observation and exact policy/input versions |
| Compile deterministic context | Authorized deterministic compiler service | Exact references, redaction report, rendered digest/context-bundle identity |
| Edit code, call an LLM, search source, or execute a tool | External runner under local/environment policy | Explicit external-side-effect status; no automatic proof |
| Ingest test/build/review result | Existing Phase 02 allowed actor/policy | Exact snapshot and source/evidence contract |

No role identifier grants authority by itself. `human-clarifier` is a workflow aid; it
cannot transform a service-generated response into a human answer. The stored actor
kind, actor ID, declared authority, and source invocation determine attribution.

An agent-generated planning-review or readiness-evaluation may propose findings and
scores, but a policy-required approval is a separate, human-attributed observation.
Neither an `approved` planned-commit lifecycle status nor a high score may be inferred
from the agent's own output.