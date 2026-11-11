# Phase 07 Review, Readying, and Observability Audit Matrix

**Status:** P7-01 through P7-13 row-specific strict evidence and the aggregate audit have
fresh passing evidence at their declared fixture scopes. The matrix remains authoritative
about scope: broader production orchestration and the composite criterion-coverage
traceability rule remain partial/planned where no dedicated proof exists. This matrix is
not evidence beyond the named evidence below.

## Promotion rule

No row may be labeled implemented, registered in `scripts/test/audit-manifest.json`, or
cited as a Vector receipt until the corresponding Phase 07 runtime capability is
installed, discoverable through its published command/capability surface, and proven by
a registered strict fresh-process audit. The Phase 06 fixture and local
`automation/orchestrator.js` tests do not prove Phase 07 review, human-authority,
focused-role, or workflow-observability contracts.

## Deferred invariant ledger

| Rule ID | Owner | Timing | Severity | Required future outcome | Required future evidence |
| --- | --- | --- | --- | --- | --- |
| `workflow.phase7.eligible-scoped-work` | `workflow` + `module:sdlc` | `eligibility/audit` | error | An exact scoped work item is eligible only when the selected policy's ordered requirements, applicable architecture, and test-strategy gates are ready, current, authorized, owner/scope-bound, and compatible; policy-selected unanswered clarification children block eligibility; raw intent and stale/unverifiable inputs fail closed. | **Implemented — P7-01:** installed `sdlc.eligible-scoped-work` target/readiness providers, policy schema, generic exact incoming-child read seam, focused tests, definition/catalog checks, and strict Docker PostgreSQL audit passed on 2026-09-17, including teardown/absence. Broader product-discovery and production orchestration remain outside this fixture. |
| `sdlc.phase7.exact-traceability` | `module:sdlc` + `workflow` | `mapping/audit` | error | Exact requirements, product-scoped criteria, invariants, tests/steps, checkpoints, results/snapshots, evidence, and review decisions map in both directions with immutable identities; stale, unmapped, and conflicting links are rejected. | **Implemented — P7-02:** `traceability-map` contract, deterministic `sdlc.exact-traceability` provider, public `sdlc traceability register/query` façade, focused/static evidence, and strict Docker PostgreSQL audit passed on 2026-09-17, including rejection and teardown/absence checks. P7-04 owns applicability/sufficiency; P7-06 owns acceptance. |
| `sdlc.phase7.graph-answer-results` | `module:sdlc` | `query/audit` | error | Bounded authorized graph consultation returns cited, fresh, provenance-bearing answered/partial/conflicting/stale/unavailable results and never becomes human authority or an approval. | **Implemented — P7-03:** installed bounded `sdlc graph answer` provider/command and strict authority/provenance fixture passed on 2026-09-17, including authorization/budget rejection, non-authority metadata, and teardown/absence. |
| `sdlc.phase7.coverage-evaluation` | `module:sdlc` + `workflow` | `coverage/audit` | error | Policy-aware evaluation rejects unmapped, stale, insufficient, conflicting, unverifiable, and manual-required coverage and preserves policy/evaluator provenance. | **Implemented — P7-04:** installed `sdlc policy-aware-coverage` evaluator/command and strict negative-state fixture passed on 2026-09-17, including complete/negative-state/provenance and teardown checks. |
| `workflow.phase7.independent-review` | `workflow` + `module:sdlc` | `review/audit` | error | A candidate completion is reviewed independently; implementor self-review/self-acceptance is rejected; review outcomes distinguish accept, revise, and terminal failure, and acceptance evaluates the exact criterion/invariant/test/evidence inputs required by policy. | `P7-06`: PostgreSQL state/authority integration and strict review audit. |
| `sdlc.phase7.human-unblocking` | `module:sdlc` | `inbox/evaluate/audit` | error | Selected policy explains whether an exact target auto-dispatches or needs a human question. The inbox consults permitted bounded graph context before requesting new human input; an attributed human answer changes only its declared clarification state and invalidates/re-evaluates dependent readiness; defer/reject/cancel cannot bypass a required gate. A graph answer is not a human decision or approval. | `P7-07`: authority, graph-consultation, deterministic order/disclosure, policy-escalation, stale-input, and read-after-rejection audit. |
| `sdlc.phase7.focused-role-boundary` | `module:sdlc` | `role/audit` | error | Decomposer and explorer have closed, upstream-eligible one-target inputs/outputs; they preserve attributed requirement, product-scoped criterion, invariant, test-step, and execution-package mappings, create inference proposals/questions only, and do not execute, answer, select required policy, allocate criterion IDs, grant dispatch, claim coverage sufficiency, or close work. | `P7-08`, `P7-09`: role fixtures, provenance, invalid-input/handoff rejection, and boundary audit. |
| `workflow.phase7.run-health` | `workflow` + `runner` | `observe/audit` | error | Status/event projections safely distinguish lifecycle liveness, lease/budget containment, actual command/validation outcomes, capture/ingestion state, read-only mapped coverage state, and inferred commentary. | `P7-10`: injected secret/stale/failure/budget/crash/misleading-summary/coverage-gap audit. |
| `sdlc.phase7.criterion-coverage-traceability` | `module:sdlc` + `workflow` | `coverage/review/audit` | error | Each acceptance/revision decision can traverse both directions between an exact requirement plus product-scoped criterion or exact invariant, mapped test case/step and validation checkpoint, observed run/result/snapshot, evidence applicability, and review/completion decision. Unmapped, stale, insufficient, conflicting, or manual-required coverage cannot be accepted. | **Planned:** P7-04, P7-06, P7-09–P7-13 and the aggregate 69/69 audit pass provide contributing bounded evidence, but no dedicated executable audit currently owns the complete bidirectional criterion-to-review contract. Do not promote this rule or P7-12 on aggregate success alone. |
| `workflow.phase7.readying-review-path` | `workflow` + `module:sdlc` | `operator audit` | error | An upstream-eligible simple work item with exact requirement/criterion/invariant/test mappings is proposed/readied after a required human answer, executed through Phase 06, independently reviewed, and reaches accepted or revision-required with exact provenance and coverage state. | **Partial executable — P7-11 fresh bounded fixture:** strict fresh-process PostgreSQL/Git fixture passed on 2026-09-17 for exact input seeding, isolated runner capture, independent review, self-review rejection, and teardown/absence; broader readying orchestration remains outside this fixture. |
| `workflow.phase7.hello-world-pipeline` | `workflow` + `module:sdlc` + `runner` | `operator audit` | error | The captured ambiguous request `build a hello world app` is preserved as command/requirement provenance but does not pass readiness while language is unresolved; selected policy asks one human language question, an attributed answer invalidates and re-evaluates readiness, and only the successor-ready item is implemented by a simulated runner-bound implementor as a minimal selected-language Hello World application. Candidate commit, terminal-output behavior result, uploaded/ingested Phase 02 observations, exact mappings, independent review, and completion are captured without treating agent claims, summaries, or a passing command as authoritative evidence. | **Partial executable — P7-13 fresh bounded fixture:** strict deterministic Hello World fixture passed on 2026-09-17 for command provenance, language blocking/answer, Git candidate, terminal output, exact mapping, independent review, and teardown/absence; broader production orchestration remains outside this fixture. |

## Required future operator fixture

The Phase 07 fixtures must use generated identifiers and prove an upstream-eligible
simple work item with exact requirement, product-scoped criterion, invariant where
applicable, test-case, and test-step mappings; one bounded attributed decomposition/
design/execution-package proposal; a policy-auto-dispatch path; a separate
policy-required human-question path with human-attributed answer and deterministic
re-evaluation; Phase 06 candidate-commit execution/capture/ingestion; independent
review; accepted or revision-required outcome; coverage-gap/stale/insufficient or
manual-required non-acceptance; secret-safe event/status output; summarizer
non-authority; and final durable fixture teardown/absence. The P7-13 scenario must
additionally capture the initial `build a hello world app` command and requirement, prove
that unresolved language ambiguity blocks readiness, create a policy-selected human
question, record the human answer, invalidate and re-evaluate readiness, and only then
have the simulated implementor write the selected-language Hello World application in the
isolated repository. Running the app and capturing its terminal output, exit status, and
output digest is the minimal declared behavior result; the audit must show its upload/
ingestion receipt, candidate diff/OID, exact traceability, independent review, completed
work-item state, and teardown. Every rejected write requires a named read-after-rejection
non-persistence check.

The future audit uses stable `H*`, `B*`, `N*`, `C*`, and `T*` operation IDs, prints
safe raw operation evidence and assertion results, and reports `PROVEN` only when every
required evidence operation passes.
