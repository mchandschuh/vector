# Step P8-07 — Define SDLC role profiles, clarification target, and successor/package requirements

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P8-07`. This is the SDLC semantic bridge from P8-02
bounded intake and P8-03/P8-05 generic profile/capability matching to the first clarification-author
target. Workflow mappings: §§5–6, 13, 35–37, and 46–47.

Prerequisites: P8-02, P8-03, and P8-05 are proven. P8-06 is expected before live agent question/wait
use but is not required to define static SDLC target/package semantics. Do not implement descriptor
admission (P8-10), a worker loop (P8-11), a live question (P8-13), or answer/resumption (P8-14).

## Required reading

1. [`../todo.md`](../todo.md) P8-07, the profile/target/successor/language coverage entries, the
   dependency chain, required invariants, and deferrals; P8-01 through P8-06 final artifacts.
2. [`../../07/README.md`](../../07/README.md), [P7-01](../../07/steps/P7-01-eligible-scoped-work-and-readiness.md),
   [P7-07](../../07/steps/P7-07-human-inbox-and-readiness-unblocking.md), and
   [P7-13](../../07/steps/P7-13-hello-world-automation-pipeline.md).
3. `modules/sdlc/index.mjs`, module catalog, `SdlcEligibleScopedWork{Target,Readiness}Provider.mjs`,
   `SdlcPlannedCommit{Target,Readiness,Context}Provider.mjs`, clarification/inbox/role providers,
   exact traceability provider, and runner ingestion coordinator.
4. SDLC definitions for `work-item`, `execution-policy-profile`, `execution-package`,
   `planned-commit`, `clarification-request`, `requirement`, `test-case`, and relevant relationships.
5. `src/core/workflow/contracts.ts`, P8-03 profile contracts, P8-05 execution requirement contracts,
   `WorkflowTargetService.ts`, `WorkflowReadinessService.ts`, and existing module registry/provider
   selection conventions.
6. Phase 07 Hello World audit/fixtures and schema/module catalog/audit manifest conventions.

## Objective

Define the SDLC-owned semantics required to turn a P8-02 bounded Hello World intake into a registered,
exact clarification-author Workflow target. Declare the three bounded roles—clarification author,
Hello World implementor, and independent reviewer—as module vocabulary bound to exact generic profile
and capability declarations. Define policy-selected language choices and immutable successor/package
rules without allowing an agent/profile to answer, approve, dispatch, execute, self-review, or claim
evidence.

This row supplies static, deterministic domain records/providers and target registration. It does not
persist agent output: P8-13 uses the selected clarification-author profile/target after a worker and
restricted session exist.

## Required SDLC semantic contract

Define all of the following in checked-in schemas/providers/policies, using exact references and
canonical digests:

- **Profiles:** exact generic P8-03 profile declaration references for
  `sdlc.clarification-author@1`, `sdlc.hello-world-implementor@1`, and
  `sdlc.independent-reviewer@1`; their opaque capability IDs, allowed operation categories, non-secret
  model/runner constraints, output contracts, and explicit denied authority.
- **Clarification target:** a provider-recognized exact work/package record derived from P8-02 intake,
  with originating command, parent work item, repository/branch/base context, selected language policy,
  intended human answerer policy, bounded question contract reference, and P8-05 execution requirement.
  The target provider must resolve only the exact record it was asked to register.
- **Readiness:** deterministic readiness is `auto-dispatch` only when supplied P8-02 scope gates and
  policy are current and the target has a valid clarification-author requirement. A target with a
  completed/persisted clarification must not create a duplicate author target. Unknown language policy,
  missing profile/capability declaration, stale input, invalid intended answerer, or unavailable exact
  reference fails closed with ordered reasons.
- **Language policy:** supported values are explicit (initially JavaScript and Python only), normalized
  aliases are declared rather than guessed, question text/options/answer format are policy-selected,
  and no default/client deterministic language answer replaces the human decision.
- **Successor/package mapping:** define how an eventual valid answer maps immutable predecessor intake/
  work/clarification records to successor scoped work, planned commit, execution package, policy,
  validation checkpoint, role requirement, and update/invalidation policy. P8-14 executes that mapping;
  this row only validates/specifies it. Preserve exact U1/U2 criterion/test inputs and no silent retarget.

## Numbered delivery steps

1. **Reconcile schemas and profile source.** Decide whether profile declarations are module manifest
   contributions, persisted generic P8-03 records referenced by SDLC policy, or both; follow P8-03's
   proven contract. Add only cataloged SDLC schemas/relationships/definition metadata needed for exact
   profile/target/language/successor semantics. No module DDL.
2. **Implement profile/target providers.** Add module-owned declarations and target/readiness/context
   providers using generic read-only Workflow records/facades. Register them in `vdbDomainModule` only
   through the established provider lists. Validate exact target identity/provider version, canonical
   input digest, repository scope, policy/profile compatibility, and deterministic ordered reasons.
3. **Implement bounded registration façade.** From a valid P8-02 intake receipt, create/reuse only the
   planned clarification-author target/package and register its exact record through
   `WorkflowTargetFacade`. Source idempotency must distinguish identical replay from changed input;
   register no queue entry or attempt and do not create the clarification request itself.
4. **Test semantic and authority boundaries.** Prove each role profile has only declared capability IDs,
   no secret/credential fields, no default language, no agent answer/approval/acceptance authority,
   exact language-policy validation/alias handling, input freshness, current profile declaration,
   target identity/provider mismatch rejection, registration replay/conflict, and successor mapping
   preservation. Every rejected record/registration proves read-after-rejection non-persistence.
5. **Add strict PostgreSQL audit.** Register a Phase 08 SDLC role-target audit with generated intake,
   repository, policy, criterion/test, and profile fixtures. Prove valid exact clarification target
   registration, capability requirement provenance, `auto-dispatch` readiness only under hard gates,
   missing/stale/disabled profile or invalid language policy rejection, no generated question/answer/
   queue/lease, synthetic generic profile portability as applicable, teardown, and absence.
6. **Validate and commit.** Run focused SDLC/core provider/schema tests, definition/catalog checks,
   typecheck, audit manifest/matrix checks, strict audit, and `git diff --check`; refresh the dossier
   and commit only P8-07 artifacts. **Proposed commit message:**
   `P8-07: Define SDLC clarification workflow targets`

## Implementation notes

- Existing focused explorer output may contain `questions`, but it is a pure proposal and cannot be
  treated as an agent profile or a persisted clarification. Preserve that boundary.
- Existing `sdlc.eligible-scoped-work` has an eligibility extension and child-question blocking rule;
  do not replace it with language inference. Add a provider/extension only if exact semantics cannot be
  expressed through the established contract.
- Existing `execution-policy-profile`, `execution-package`, and `planned-commit` schemas have closed
  payloads. Any P8 additions must be deliberate compatible definition evolution with current catalog/
  schema validation and exact digest/context-provider updates.
- P8-08 alone reconciles/queues registered targets. P8-13 alone validates a live agent question and
  creates the clarification request; P8-14 alone persists a human answer and materializes successors.

## Explicit non-goals

Do not add generic profile/worker storage, change claim SQL, enter a wait, run reconciliation, expose
agent tool descriptors, launch Cline, persist an agent question, create a human answer, automatically
materialize a successor, ingest evidence, or dispatch review.

## Definition of done

`P8-07` is `proven` only when strict schema/provider/PostgreSQL evidence proves P8-02 intake can create
and register one exact policy-valid clarification-author target with versioned profile/capability and
successor-package provenance, while invalid/stale/unauthorized semantics fail closed without queue,
agent, human-answer, or execution side effects.
