# Phase 06 Documentation Review Iterations

> **Supersession note (2026-09-15):** The earlier broad agent-ready-planning design
> below remains useful rationale but its delivery order is superseded by the interlaced
> Phase 06/07 ledgers. Phase 06 now proves the Workflow W1–W6 automatic-execution
> happy path; Phase 07 owns review/revision, human inbox, and focused agent
> decomposition/exploration roles. Prompt/context compilation is deterministic, not an
> agent role.

This log records five completed documentation-review passes plus the later requested
file-by-file refinement loop. Neither is implementation or runtime-validation evidence;
the package remains proposed-only.

| Pass | Primary lens | Findings and refinements | Outcome |
| --- | --- | --- | --- |
| 1 | Logical consistency | Distinguished work items from planned commits; separated planned-commit lifecycle from readiness, confidence, and chunking; made readiness a versioned evaluation rather than a mutable agent label. | Incorporated in domain model and readiness contract. |
| 2 | Agent usability | Added explicit human outcomes for defer/reject/more exploration, clarified that they preserve a required block, and added a compiled-prompt stop contract for bounded agent execution. | Incorporated in the inbox and prompt contracts. |
| 3 | Extensibility | Introduced versioned policy profiles, stable factor IDs with declared missing-data semantics, rule IDs inside instruction packs, portable role metadata, exact policy provenance, and optional future rule promotion. | Incorporated without changing domain-neutral core ownership. |
| 4 | Functional safety | Separated external model/editor/tool effects from durable mutations; required explicit policy-authorized adapters for external action; preserved Phase 02 snapshots/evidence/review authority; prohibited role names from granting human authority. | Incorporated in role CLI, authority, and recovery rules. |
| 5 | Correctness and completeness | Added runtime-availability caveat, proposed-command collision warning with `sdlc run ingest`, explicit nested clarification-question references, Phase 02 gate composition, stale-input rules, planning-review coverage, human inbox ranking explanation, phase gate, and test/audit ledger. | Initial five-pass review passed; implementation evidence remains pending. |

## Per-file refinement loop

Each row follows the requested sequence: research the applicable existing contract,
check cross-document consistency, apply the resulting refinement, then move to the
next file. “Research” here means repository-local authoritative Phase 02 contracts and
implemented module command behavior; no external framework claim was imported.

| File | Research and consistency check | Applied improvement |
| --- | --- | --- |
| `README.md` | Current roadmap has Phases 1–4 and deferred Phase 5 retrieval; Phase 02 owns clarification/evidence/module boundaries. | Declared Phase 06 a proposed placement, stated its single-repository entry conditions, and kept retrieval candidate-only. |
| `domain-model.md` | Phase 02 exact endpoint, relationship-storage, assertion, clarification, and mutation-plan contracts. | Added same-namespace scope, exact nested rule/question addressing, direct/asserted classification, no-dry-run-record rule, and separate agent proposal/human approval. |
| `readiness-and-chunking.md` | Phase 02 applicability ordering and stale/unverifiable behavior. | Added ordered conservative evaluation, input digest/evaluator provenance, bounded exceptions, safe batching, and cache re-resolution. |
| `instructions-and-prompts.md` | Phase 02 minimization, redaction incident, retention, and bounded handoff rules. | Added deterministic rule precedence, bounded/reproducible context selection, required-budget blocks, selection watermark, and transient prompt retention. |
| `human-decision-inbox.md` | Implemented clarification payload/gate commands and human-only answer contract. | Bound ranking to stable question fields, added authorized/partial queue reads, and marked defer/reject as future transitions rather than implemented behavior. |
| `role-runners-cli.md` | Installed `sdlc run ingest`, planning idempotency, handoff, trusted-module, and command metadata patterns. | Selected `sdlc role <role>` as the primary safe family; retained the requested `sdlc run <role>` spelling only as a guarded alias; added canonical receipt semantics. |
| `data-flows.md` | Phase 02 transaction sequencing, read-after-rejection, external execution, snapshot, and retry contracts. | Added per-role durable boundaries, capability fail-closed checks, external snapshot sequencing, ingestion-only retry, and recovery rules. |
| `review-iterations.md` and `todo.md` | Current package changes plus Phase 02 test-plan ownership/fixture/audit requirements. | Recorded this loop, aligned the backlog to the refined contracts, and expanded the required test/operator evidence. |

## Final cross-document checks

- All references to a role runner call it a **proposal** until `phase-6-enabled` module
  capability and CLI help prove availability.
- All readiness/prompt outputs cite exact input and policy versions, and all relevant
  source changes force re-evaluation.
- The primary proposed role family is `sdlc role <role>`; `sdlc run <role>` is not
  implemented and cannot be registered until it proves safe alongside `sdlc run ingest`.
- Human clarification uses the existing version-preserved clarification lifecycle and
  cannot be impersonated by agent/service actors.
- Prompt compilation returns a digest-bearing, redacted context package but never
  claims a model call, file edit, Git commit, test outcome, review approval, or proof.
- Phase 02 remains the sole specified mechanism for exact snapshot/run/evidence/review
  handling; this phase adds planning orchestration, not replacement evidence semantics.
- Every external model/search/editor/tool action remains opt-in, adapter-bounded, and
  non-transactional; durable status requires a separately validated observation.