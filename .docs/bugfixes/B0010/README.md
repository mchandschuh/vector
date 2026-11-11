# B0010 — Close the P9-07 durable assumption contract
## STATUS: IMPLEMENTATION_COMPLETED

Purpose

B0010 is a documentation/planning repair for the contract gap that stopped
P9-07 — Versioned low-risk defaults as assumptions
before runtime implementation.

The earlier B0010 draft accurately documented the blocker but intentionally did not resolve it.
This revision closes the missing representation and authority decisions and records the completed
sequential implementation/evidence work for P9-07. B0010-01 through B0010-07 are committed in
order; P9-07 is proven by the dedicated strict owner and final gate. P9-08 remains the exact
planned successor and must not begin until its own relationship contract work opens.

Observed condition

The adopted Phase 09 default policy already required all of the following:

a default may apply only under an exact adopted policy/version for the current product context;

every applied default is durable and explicitly an assumption, never a verified human fact;

policy mismatch, insufficient/ambiguous applicability, or material risk fails closed;

assumptions preserve policy/source provenance and support later review, expiry, and bounded
downstream reevaluation.

The authoritative P9-07 step nevertheless left the durable representation unresolved between a
nested feature.productBoundary representation and pulling the later planning-issue decision
forward. P9-D08 deferred the general planning-issue
representation to P9-18. The implementation agent correctly stopped rather than selecting an
unapproved representation.

This is a planning/contract completeness defect, not evidence of a failing runtime behavior.
No P9-07 runtime existed when the blocker was recorded.

Confirmed evidence

P9-07
explicitly required either a minimal product-boundary assumption representation or an early
planning-issue decision.

Phase 09 decisions approved the semantics of
versioned low-risk defaults but deferred the planning-issue representation.

Phase 09 todo and audit matrix initially recorded P9-07 as blocked with no runtime/audit evidence;
that historical state is preserved in commit `5fe2788`. The final B0010 gate now records fresh
strict PostgreSQL/operator evidence and truthful P9-07 promotion.

The historical active-task dossier records the stop decision and must remain truthful evidence of
that earlier blocked attempt:
todo, notes, and
review.

P9-06's exact product-boundary lifecycle predecessor was recorded as proven at commit 3144d00;
the supplied snapshot does not contain .git, so this README does not claim an independent Git
inspection of that commit.

The previous blocker-documentation commit 5fe2788 was supplied as repository context, but the
supplied snapshot likewise does not contain .git; this README does not claim independent Git
inspection of it.

Impact before this resolution

P9-07 could not safely begin because implementation would have had to invent at least one of the
following: durable assumption identity, field shape, default applicability evidence, policy
authority, review/expiry semantics, or blocker behavior. P9-08 could not open from a blocked P9-07
predecessor.

Adopted resolution

This request is the human planning authorization to close the P9-07/P9-18 representation boundary.
The following decisions are approved as the B0010 Phase 09 amendment
phase09-b0010-assumption-contract@1.0.0.

B0010-D1 — Use one first-class planning-issue logical type

Phase 09 will use a first-class SDLC logical record type named planning-issue for durable planning
issues. P9-07 introduces the type with an assumption-only v1 schema. P9-18 later evolves the same
logical family to add ambiguity and contradiction semantics; it must not introduce a second,
competing assumption representation.

This deliberately pulls the representation portion of P9-D08 forward while leaving the broader
ambiguity/contradiction lifecycle in P9-18/P9-19.

The representation uses the existing generic immutable logical-record/version services. It requires
no module-private table, SQL migration, or private issue store.

B0010-D2 — P9-07 schema v1 is assumption-only and closed

The P9-07 planning-issue payload v1 must be schema-addressable and closed. Its required semantic
shape is:

logicalType: planning-issue

payload:
  kind: assumption                       # v1 permits only this value
  state: active | review-required | expired | resolved
  materiality: non-blocking | blocking
  statement: non-empty string
  product: exactRef                      # exact feature/product version
  owner: actorRef                        # authority responsible for review/follow-up
  sourceRefs: exactRef[]                 # exact facts/sources used by the evaluation
  affectedRefs: exactRef[]               # exact known semantic dependents; may initially contain only product
  affectedGates: string[]                # bounded gate identifiers, never implicit global blocking

  assumption:
    origin: policy-default
    defaultId: non-empty string          # stable ID inside the adopted policy
    appliedValue: JSON-compatible value  # exact value snapshot that was applied
    appliedValueDigest: sha256 digest    # canonical digest of appliedValue
    policy:
      id: non-empty string
      version: non-empty string
      digest: sha256 digest
    applicability:
      evaluatorId: non-empty string
      evaluatorVersion: non-empty string
      result: eligible-low-risk           # persisted assumptions only exist for positive applicability
      inputRefs: exactRef[]
      inputDigest: sha256 digest
    appliedBy: actorRef                   # deterministic module/service actor, not a human-fact assertion

  review:
    triggers: one or more of
      - policy-superseded
      - applicability-input-superseded
      - expires-at
      - explicit-review
    expiresAt: RFC3339 timestamp          # present only when expires-at is configured

exactRef means { namespace, logicalId, recordId, version }. actorRef means the existing closed
{ kind, id } authority shape used by the SDLC module.

The implementation may add system metadata required by existing generic record conventions, but it
must not weaken or hide the fields above behind an unconstrained extension object.

B0010-D3 — Default applicability is a narrow deterministic evaluation

P9-07 owns a default-applicability evaluator, not the later general P9-20 risk/domain
classification system.

Its authoritative inputs are:

the exact current product/feature ref;

the exact adopted policy identity/version/digest;

the stable defaultId selected from that policy; and

every exact source/input ref actually consulted by the policy rule.

The evaluator computes and records a canonical input digest. A default may be persisted only when
the adopted policy positively establishes the closed result eligible-low-risk from those exact
inputs. Absence of a recognized risk signal is never sufficient to produce eligibility.

If the evaluator cannot positively establish eligibility, it fails closed. Later P9-20 risk/domain
classification may become an additional exact applicability input, but P9-07 does not fabricate or
pre-implement P9-20 semantics.

B0010-D4 — Blocked evaluation is structured and non-mutating

P9-07 does not create a durable ambiguity/contradiction issue merely because a default cannot be
applied. Until P9-18 defines those kinds, the default evaluator returns a closed structured blocker
result and performs zero mutation.

Required result semantics:

outcome: applied | blocked
policy: { id, version, digest }
defaultId: string
inputRefs: exactRef[]
inputDigest: sha256 digest
reasonCodes: ordered closed reason-code list
requiredAction: none | refresh-inputs | classify-context | human-review | use-matching-policy
assumption: exactRef                     # present only for outcome=applied

At minimum, the closed blocked reason vocabulary must distinguish:

POLICY_NOT_ADOPTED;

POLICY_VERSION_MISMATCH;

APPLICABILITY_UNCLASSIFIED;

APPLICABILITY_AMBIGUOUS;

MATERIAL_RISK;

INPUT_STALE; and

UNAUTHORIZED.

Every blocked path is non-mutating and requires read-after-rejection evidence in the dedicated P9-07
audit. This structured result satisfies P9-07's blocker requirement without prematurely implementing
P9-18 ambiguity/contradiction persistence.

B0010-D5 — Policy authority may materialize an assumption; agents may not

An applied assumption is finalized only by the deterministic SDLC default-policy service after an
exact adopted policy/version/digest returns eligible-low-risk for the exact input set. This is
delegated policy authority, not a claim that a human stated or verified the assumption.

A planning/model agent may not create or finalize the durable assumption directly.

A model confidence score is never an applicability input or authority signal.

A human remains the authority for adopting/changing the governing policy and for decisions that the
policy routes to human-review.

If a human later supplies a fact or decision that supersedes the assumption, the system creates the
appropriate immutable successor/decision; it never relabels the historical policy assumption as a
human fact.

B0010-D6 — Review, expiry, and reevaluation use immutable successors

An assumption is never updated in place. Review processing reads the current exact issue version and
creates an immutable successor using ordinary CAS/version semantics.

expires-at reached -> successor state expired;

governing policy version no longer current -> successor state review-required;

exact applicability input superseded -> successor state review-required;

explicit authorized review -> successor state remains active, becomes resolved, or otherwise
changes only through a validated successor allowed by the closed lifecycle.

Reapplication after review requires a fresh applicability evaluation against current exact inputs and
current policy. Historical issue versions remain readable.

Downstream readiness/planning artifacts that depend on an assumption must cite the exact
planning-issue version. Existing exact-input dirty/reconciliation behavior then makes only those
citing targets stale; unrelated work is not globally invalidated. P9-22/P7 consumers own their own
readiness logic rather than P9-07 creating a parallel invalidation engine.

B0010-D7 — Relationship boundary for P9-07 and P9-08

P9-07 does not depend on a new relationship predicate in order to persist or evaluate an assumption.
The issue payload's exact product, sourceRefs, affectedRefs, and affectedGates are the P9-07
authoritative dependency data.

P9-08 must reconcile graph queryability by evolving the existing contains relationship endpoint
contract to permit:

feature --contains--> planning-issue

while retaining contains' existing untilInvalidated carry policy and endpoint/cycle enforcement.
P9-08 must prove the endpoint change is compatible and non-mutating on invalid use. P9-07/P9-08 must
not repurpose the existing evidentiary contradicts, the current restricted dependsOn, or
resolvedBy predicates for semantics they do not support.

The integrated P9-09 fixture may then require the containment edge after P9-08 has installed/proven
it; P9-07's dedicated runtime proof itself does not require P9-08 to have already run.

B0010-D8 — P9-18 reconciliation is now closed

P9-18 no longer chooses whether assumptions use product-boundary nesting versus a planning-issue
record. That choice is closed here.

P9-18 must:

reuse/evolve the planning-issue logical family introduced by P9-07;

preserve all valid P9-07 assumption records and semantics;

add governed ambiguity and contradiction kind-specific contracts only after their authority and
relationship semantics are defined;

never create a competing durable representation for policy-default assumptions;

not repurpose the existing evidentiary contradicts predicate without an explicit compatible
relationship-definition change; and

leave human-question state in the existing clarification-request contract.

If a future non-policy assumption kind genuinely requires semantics incompatible with the P9-07
policy-default assumption contract, P9-18 must document an explicit schema-versioned extension and
correspondence rule rather than silently overloading v1.

P9-07 implementation contract after B0010

P9-07 was reopened from the proven P9-06 predecessor and completed in small numbered commits:

adopt this B0010 amendment in the authoritative P9 decision/step/status documents;

register the closed planning-issue v1 assumption schema and focused schema/DTO tests through the
existing SDLC module mechanism, with no private DDL;

implement the deterministic default-applicability evaluator and immutable assumption
create/review-successor service using existing generic records/CAS/idempotency facilities;

expose the smallest existing-pattern public/CLI surface required to demonstrate the behavior;

add the dedicated strict P9-07 operator audit covering positive application, policy/version
mismatch, unclassified/ambiguous context, material risk, stale input, unauthorized application,
replay/idempotency, expiry/review successor behavior, exact provenance, targeted freshness inputs,
read-after-rejection non-mutation, and fixture teardown; and

rerun affected predecessor regressions, synchronize the Phase 09 matrix/todo truthfully, and mark
P9-07 proven only after the dedicated strict owner and final C7 gate passed. P9-08 remains planned
and successor-gated for its own endpoint/carry-policy implementation.

The implementation agent must create a fresh .docs/current-task/{todo,notes,review}.md dossier for
P9-07. The historical blocked dossier linked above remains evidence of the earlier stop and is not
retroactively rewritten.

Required P9-07 use-case/evidence closure

P9-07 implementation must still prove all existing obligations:

P9-07-I1: exact adopted policy/version and exact context inputs are required;

P9-07-I2: the durable record is an attributed assumption and never a verified human fact;

P9-07-I3: mismatch, ambiguous/unclassified applicability, or material risk yields a structured
non-mutating blocker;

UC-01: matching low-risk local-product policy may apply;

UC-11: the assumption is visible, attributable, and changeable through immutable successor
semantics;

UC-12 / UC-23: customer/financial/high-impact cases do not inherit low-risk defaults by
absence of contrary evidence; and

UC-40: expiry/review affects only work that cites the exact assumption or an evaluation that
depends on it.

Implementation evidence is complete: C2–C5 focused/module evidence, C6 strict PostgreSQL/operator
evidence, and C7 final predecessor/quality/catalog/manifest/matrix/full-suite evidence are recorded
in the current-task dossier and committed implementation history.

Status and next action

Resolved by B0010

The following formerly missing planning decisions are now closed:

durable assumption representation;

exact assumption schema/DTO fields;

authority permitted to materialize an assumption;

narrow default-applicability inputs/result semantics;

structured fail-closed blocker representation;

expiry/review/successor/reevaluation semantics;

the P9-07 relationship boundary and P9-08 containment follow-up; and

the P9-07/P9-18 representation reconciliation.

Still not implemented or proven

P9-07 runtime, schema, command, lifecycle, strict PostgreSQL/operator, teardown, predecessor, and
full-suite evidence is now proven by the sequential B0010 commits and C7 final gate.

P9-08 remains planned and successor-gated; it owns its own relationship endpoint/carry-policy
implementation and is not opened or claimed complete by B0010.

The correct B0010 status is therefore IMPLEMENTATION_COMPLETED. This status does not imply P9-08
implementation or completion.

Scope and non-goals

B0010 is documentation/planning only. It does not itself modify runtime source, module schemas,
PostgreSQL migrations, tests, audit scripts, manifests, package files, or .docs/current-task/*.
It does not implement ambiguity/contradiction lifecycle, risk classification, human-question
selection, architecture selection, or agent authority.

Validation and limitations

For this planning revision, validation is limited to documentation inspection and repository-relative
link/scope checks. Runtime behavior and all P9-07 implementation evidence remain unavailable by
design.

The supplied snapshot does not contain .git, so commit-history assertions cannot be independently
validated here. That limitation does not change the adopted planning decision above; the repository
implementation agent should inspect the actual Git history before making the P9-07 implementation
commits as required by the bugfix/process skills.