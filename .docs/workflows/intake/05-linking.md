# Linking

> **The v3 design governs.** Where this document differs from the v3 design, [10-intake-and-hot-upgrade.md](10-intake-and-hot-upgrade.md) governs. The replacement decisions are in "Amendments to earlier plans" in [12-integration-review.md](12-integration-review.md). The text below is kept unchanged for its rationale.
>
> **Amendment by the v3 design** (row "01, 03, 05" of "Amendments to earlier plans" in [12-integration-review.md](12-integration-review.md)): Preserve originals, forbid ungoverned fit, use stable output roles and require all mandatory links before publication.

Labels (**Exists**, **Proposed**, **Inferred**, **Unverified**) are defined in [README.md](README.md).
Everything in this document is **Proposed** unless a citation says it exists.

Three definitions do this work ([02-work-queue-definitions.md](02-work-queue-definitions.md)):
`intake.link-find` (deterministic), `intake.link-judge` (agentic), `intake.link-apply` (deterministic).
The provenance edge is created earlier, by `intake.persist`, in the same mutation plan as the record.

## What exists

| Fact | Source |
| --- | --- |
| A relationship type definition has a predicate, a category (`logical`, `evidentiary`, `lineage`), endpoint rules (`allowedLogicalTypes` per side, or exact `allowedEndpointPairs`), cardinality, required-relationship rules, a storage mode (`direct`, `asserted`, `materialized`), a cross-namespace posture (`allow`, `deny`, `inherit`) and a carry policy | `src/core/relationships/relationshipDefinition.ts:4`, `:20-47`, `:50`, `:54`, `:58`, `:62-110` |
| Definitions resolve by exact predicate in the namespace, then the namespace default for the category, then the protected core default | `src/core/relationships/PostgresRelationshipDefinitionResolver.ts:6`, `:16-19` |
| The core default is intentionally permissive: an undeclared predicate between any two types is accepted | `.docs/decisions.md`, D5 |
| The lint service reports, without changing anything, `UNREGISTERED_PREDICATE` and `REQUIRED_RELATIONSHIP_MISSING` among others | `src/core/relationships/RelationshipLintService.ts:5-11`, `:49` |
| A relationship whose endpoints are in different namespaces is refused unless its definition says `allow` (or `inherit` with an inherited allowance) | `src/core/relationships/RelationshipContractValidator.ts:29` |
| Cross-namespace links are stored only as assertions, through a coordinator that requires both the authorization policy's `canCreate` and a definition with `crossNamespace: 'allow'` | `src/core/assertions/CrossNamespaceAssertionCoordinator.ts:78`, `:87`; `.docs/decisions.md`, D8 |
| The authorization policy in use denies every namespace pair | `src/core/relationships/crossNamespacePolicy.ts:87-107`; wired at `src/core/cli/ContextFactory.ts:148` |
| A cross-namespace endpoint must be a qualified reference; a bare id is never accepted | `crossNamespacePolicy.ts:36-44` |
| A semantic link proposal is a record (`semantic-link-proposal`, kind `internal`) with states `proposed`, `accepted`, `rejected`. It is created for two current, active, embedded records of one namespace whose cosine similarity meets a threshold. Accepting it creates a governed assertion and requires the predicate's definition to have storage mode `asserted`. The service "never treats similarity as a relationship fact" | `src/core/retrieval/SemanticLinkProposalService.ts:9-10`, `:57`, `:77-91`, `:105-113`, `:143`; commands `src/commands/semantic-links-{propose,review,accept,reject}.command.ts` |
| A mutation plan can create direct relationships and assertions together with records | `src/core/mutations/contracts.ts:14`, `:24`, `:30` |
| Example of a module definition: `observationOf`, from `habit-observation` to `habit`, direct, cross-namespace `deny` | `habits:schemas/definitions/relationships/habits-relationship-observation-of.definition.json` |

## Rules

1. **Only declared predicates.** Intake creates an edge only under a definition that resolves by exact
   predicate in the namespace. It never relies on the permissive core default, because that would let a
   model invent predicates that the lint service then reports as unregistered.
2. **Only allowed endpoints.** The definition's endpoint rules must admit the two logical types
   (`isLogicalTypeAllowed`, `isEndpointTypePairAllowed`, `relationshipDefinition.ts:145-153`). The
   write path enforces this again.
3. **Same namespace.** Intake creates no cross-namespace link. With the deny-all policy it could not.
   A candidate in another namespace is recorded on the item as a finding for a person.
4. **Similarity proposes, it does not assert.** The rule of the existing proposal service applies to
   every edge intake creates from search results.
5. **A missing relationship type is a vocabulary gap.** If the model says two records are related in a
   way no declared predicate expresses, `intake.link-apply` opens or joins a `vocabulary-gap` of kind
   `relationship-type` ([04-vocabulary-gap.md](04-vocabulary-gap.md)). The item is not held for it.

## Step 1. Provenance (in `intake.persist`)

Every record created by intake has an edge to its intake item: predicate `derivedFromIntake`, category
`evidentiary`, source any type, target `intake-item`, storage mode `direct`, cross-namespace `deny`.
This is one new core relationship definition, in `modules/core/module-catalog.json` beside the existing
core definitions. It answers "where did this record come from" for every intake-created record, and it
is the edge a person follows to undo a wrong classification.

A record with only this edge is not yet connected to the domain graph. The next steps address that.

## Step 2. `intake.link-find` (deterministic)

The target is an item in `persisted`. The work reads the created record, the active relationship
definitions of the namespace, and the item's classification.

1. **Applicable definitions.** Every active definition whose endpoint rules admit the new record's type
   on one side. For each, the counterpart types it allows on the other side.
2. **Explicit references.** A payload field or a phrase in the item that names an existing record
   exactly (a logical id, or a title that matches exactly one current record of an allowed counterpart
   type) yields a candidate with method `explicit`.
3. **Required edges.** For each applicable definition with a required-relationship rule for the new
   record (`RequiredRelationshipRule`, `relationshipDefinition.ts:35-47`), the candidates for that rule
   are collected first, and the rule is marked on the item so that step 4 can tell whether it was
   satisfied.
4. **Search candidates.** For each applicable definition and counterpart type: a vector search with the
   new record's text as the query and `logicalTypes` set to the counterpart types
   (`src/core/contracts/SearchProvider.ts:4-31`), keeping the top few above a floor. The record itself is
   embedded asynchronously after it is written, so the query is its text, not its stored vector.
5. **Cardinality pre-check.** A candidate that would break a `one` cardinality that is already used is
   dropped, with a note.

Result: with only `explicit` candidates that are unambiguous (one counterpart per definition), the work
creates those edges in one mutation plan and writes `linked`. With no candidates and no required rule,
it writes `linked` with `orphan: true` when the namespace has other records of connectable types and
`orphan: false` when the record is the first of its kind. Otherwise it writes `link-candidates`.

## Step 3. `intake.link-judge` (agentic)

The target is an item in `link-candidates`.

- **Context.** The new record; for each candidate, the counterpart record's title, summary and a bounded
  part of its content, and the definition's predicate, direction and description.
- **Output.** For each candidate: `{ "verdict": "related" | "not-related", "confidence": …, "evidence":
  ["quote from either record"], "rationale": … }`, and optionally `missingRelationship`: a description of
  a relation that no offered predicate expresses.
- **Validator.** Every candidate in the output was in the input; no new pair and no new predicate can be
  introduced by the model.
- **Materializer.** Writes the verdicts on the item and the state `link-judged`. It creates no edge.

## Step 4. `intake.link-apply` (deterministic)

The target is an item in `link-judged`. One mutation plan:

| Candidate | Action |
| --- | --- |
| `related`, confidence at or above `autoLink` (start 0.90, not calibrated), definition storage mode `direct` | Create the direct relationship |
| `related`, confidence at or above `autoLink`, storage mode `asserted` | Create the assertion, with the intake item and the judged version as its provenance |
| `related` below `autoLink` and at or above `proposeLink` (start 0.60), storage mode `asserted`, both records embedded | Create a `semantic-link-proposal` for a person to accept or reject with the existing commands |
| `related` below `autoLink`, storage mode `direct` | Record the candidate on the item as a finding (the existing proposal can only be accepted into an assertion, `SemanticLinkProposalService.ts:143`) |
| `not-related`, or below `proposeLink` | Nothing |

Then:

- A required rule with enforcement `error` that no created edge satisfies: a `human-question` asks which
  record the new one belongs to, listing the candidates and "none of these". The item is `linked` with
  `requiredMissing: true`; the answer is applied by `intake.question-apply`, which creates the edge.
  Whether such a record can be written at all before its required edge exists depends on how the
  required rule is enforced at write time, which was not read (**Unverified**); if the write is refused,
  the required candidates must be resolved inside `intake.decide` before `ready`, and this row moves
  there.
- No edge beyond provenance, and `orphan` would be true: a low-priority, non-blocking `human-question`,
  one per item, with the nearest candidates. Orphans are also countable at any time:
  `vector intake list --state linked` with the `orphan` flag.
- `missingRelationship` present: open or join a `vocabulary-gap` of kind `relationship-type`.

The state becomes `linked`. Edges that are added later (an accepted proposal, an answered question) do
not change the item again; they are ordinary graph changes with their own journal entries.

## Why the proposal record is reused and where it falls short

`semantic-link-proposal` already gives a reviewed path from "these look related" to a governed
assertion, with the reviewer recorded. Intake reuses it unchanged. Two limits, both **Exists**:

- It needs both records to have embeddings (`SemanticLinkProposalService.ts:84-89`). A record just
  written by intake has none until the embedding worker has processed it. `intake.link-apply` therefore
  releases the attempt for a later retry when the proposal service reports that the embedding is
  missing, instead of failing.
- It covers only predicates whose definition is `asserted`. The habits definitions are `direct`. For
  those, a middling-confidence candidate has no reviewable form today. If that turns out to be common,
  the remedy is a module decision (declare the predicate `asserted`) or a small generalization of the
  proposal's accept step, not an intake workaround.
