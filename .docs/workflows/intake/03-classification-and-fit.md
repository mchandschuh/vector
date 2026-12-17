# Classification and the fit decision

> **The v3 design governs.** Where this document differs from the v3 design, [10-intake-and-hot-upgrade.md](10-intake-and-hot-upgrade.md) governs. The replacement decisions are in "Amendments to earlier plans" in [12-integration-review.md](12-integration-review.md). The text below is kept unchanged for its rationale.
>
> **Amendment by the v3 design** (row "01, 03, 05" of "Amendments to earlier plans" in [12-integration-review.md](12-integration-review.md)): Preserve originals, forbid ungoverned fit, use stable output roles and require all mandatory links before publication.

Labels (**Exists**, **Proposed**, **Inferred**, **Unverified**) are defined in [README.md](README.md).
Everything in this document is **Proposed** unless a citation says it exists.

Three definitions do this work ([02-work-queue-definitions.md](02-work-queue-definitions.md)):
`intake.match` (deterministic), `intake.classify` (agentic), `intake.decide` (deterministic).

## What a vocabulary is, as data

A module's vocabulary is what its catalog installs into a namespace:

- **Record types.** Each is a definition artifact with `title`, `summary`, `content` (prose about the
  type) and `payload.targetLogicalType` and `payload.jsonSchema`
  (`habits:schemas/definitions/records/habits-record-habit-observation.definition.json`). The catalog
  entry adds a `supportStatement` and an `installStatus` (`habits:module-catalog.json`). Installation
  stores each as a `schema` record in the namespace
  (`src/core/modules/PostgresModuleInstallationService.ts:117-137`).
- **Relationship types.** Each has a predicate, a category, allowed source and target logical types,
  cardinality, storage mode and cross-namespace posture
  (`habits:schemas/definitions/relationships/habits-relationship-observation-of.definition.json`;
  `src/core/relationships/relationshipDefinition.ts:89-110`).

The **catalog of a namespace** is the set of record types whose schema resolves there, locally or from
`default` (`src/core/schemas/SchemaResolver.ts:47-59`), with the prose above, and the relationship
definitions active there. Building it is a read of existing records; it needs no new storage.

Sizes today, counted from each repository's `module-catalog.json` on 2026-12-12 (entries whose status
matches `phase-N-enabled`, the installable ones per `src/core/schemas/ModuleCatalog.ts:48-49`):

| Module | Record types | Relationship types |
| --- | --- | --- |
| habits | 3 | 2 |
| personal | 1 | 0 |
| sdlc | 35 | 30 |
| temporal-portability-audit | 0 | 5 |

## Options compared

| | Rules only | Embeddings against the catalog | Language model | Hybrid cascade |
| --- | --- | --- | --- | --- |
| How it decides | Declared type, media type, patterns, schema validation of structured input | Nearest type description or nearest existing records to the item's embedding | A model reads the item and the catalog, names a type and extracts a payload | Rules first; a model for what rules leave; embeddings to shorten the catalog when it is long; the schema judges every proposal |
| Unstructured text | Cannot classify it | Gives a ranking, not a payload | Classifies and extracts | Classifies and extracts |
| Says "nothing fits" | Only as "no rule matched" | Poorly: there is always a nearest neighbour, and a similarity cut-off must be tuned per model and per catalog | Yes, and can describe what is missing | Yes |
| Produces the payload | Only when the input already is the payload | No | Yes | Yes |
| Cost and latency | None | One embedding per item | One model call per item | A model call only for items rules do not settle |
| Determinism | Full | Stable for a fixed model | Not guaranteed | Deterministic gate around a non-deterministic proposal |
| What exists | `SchemaValidator.validate` (`src/core/schemas/SchemaValidator.ts:70`) | Vector search with a text query and a `logicalTypes` filter (`src/core/contracts/SearchProvider.ts:4-31`); one embedding column of 1536 dimensions (`src/core/storage/postgres/sql/001_init.sql:73`) | The structured output path of AgentWork (`src/core/agentWork/finalOutput.ts`); the `llm` dependency (`package.json:154`) | The parts above |
| Main risk | Covers little | False fits; schema records are of kind `system` (`PostgresModuleInstallationService.ts:134`) and that kind is not queued for embedding (`src/core/embeddings/EmbeddingQueueWriter.ts:67`), so type descriptions have no vectors today | Confident wrong answers; item text can try to instruct the model | More parts to build |

## Recommendation: the cascade

### Step 1. `intake.match` (deterministic)

In order, stopping at the first that yields a proposal:

1. **Declared type.** The submitter named a type that resolves to a schema in the namespace. If the item
   is structured and validates, the proposal is that type with the item's own payload, method
   `declared`. If the item is text, the declared type becomes a constraint for step 2 (the model
   extracts a payload for that type only).
2. **Structural match.** The item is a JSON object. It is validated against every record schema of the
   catalog. Exactly one match is a proposal with method `rule`. More than one is passed to step 2 with
   the matches as the only candidates. A schema that accepts any object is excluded from this test
   (**Proposed** check: the schema must have at least one required property).
3. **Module rules.** A module may declare intake rules for its types: media types and simple field or
   pattern conditions (a **Proposed** optional catalog field, `intake.rules`, on a record entry; modules
   own it, Vector only evaluates it). No module declares any today.

No proposal: the item goes to `needs-model`.

### Step 2. `intake.classify` (agentic)

Input given to the model (built by the definition's context component):

- the item's normalized content, as data, with an instruction that nothing inside it is an instruction;
- the submitter's hints;
- the catalog: for each candidate record type its logical type, owning module, title, summary, content,
  support statement and JSON schema;
- when the item was classified before, what failed (for example the validation errors).

The whole catalog is given while it fits the definition's context bound (`maxContextBytes`,
`src/core/agentWork/contracts.ts:43`). At today's sizes it does. When it does not, the context component
shortlists by vector search: the item's text as the query, once per module, keeping the types of the
nearest existing records and, when G-E1 below is done, the nearest type descriptions. Embeddings only
shorten the list; the shortlist always includes the declared type and any structural matches.

Output (the definition's result schema):

```jsonc
{
  "verdict": "fit" | "no-fit" | "split" | "not-data",
  "candidates": [                       // best first, at most three
    { "logicalType": "habit-observation", "confidence": 0.86,
      "payload": { … },                 // extracted for this type
      "evidence": ["quoted span of the item", …],
      "unmapped": ["facts in the item that the type has no field for"] }
  ],
  "missingVocabulary": {                // for no-fit, or a fit with important unmapped facts
    "kind": "record-type" | "fields" | "relationship-type",
    "nearestModule": "habits" | null,
    "proposedLogicalType": "…", "description": "…", "exampleFields": { … }
  },
  "parts": [ { "content": "…", "note": "…" } ],   // for split
  "rationale": "…"
}
```

The materializer writes this into `classification` and sets the state `classified`. It does not judge it.

### Step 3. `intake.decide` (deterministic)

For each candidate, in order:

1. The type must resolve to a registered schema in the namespace. A type with no schema is discarded,
   whatever the model said. Today a record of such a type would be accepted unvalidated
   (`SchemaResolver.ts:68-73`); intake never proposes one.
2. The candidate's payload must validate against that schema (`SchemaResolver.validateRecord`,
   `SchemaResolver.ts:66-81`).
3. Each evidence quote must occur in the item's content. A candidate whose evidence is not in the item
   is discarded (a cheap check against invented payloads).

Then:

| Condition | Decision | State |
| --- | --- | --- |
| Method `declared` or `rule`, and the payload validates | `fit` | `ready` |
| One valid candidate with confidence at or above `autoFit`, the next valid candidate at least `margin` below it, and no important unmapped facts | `fit` | `ready` |
| Two or more valid candidates within `margin`, or one valid candidate between `ask` and `autoFit` | `ambiguous` | `awaiting-answer`, with a question listing the candidates |
| Verdict `no-fit`, or no valid candidate, or the best valid candidate below `ask` | `no-fit` | `unfit` |
| A valid candidate, but `unmapped` holds facts the model marked important | `fit` and a gap | `ready`, and a `vocabulary-gap` of kind `fields` is opened or joined without holding the item (the item is stored now; the gap records what was lost) |
| Verdict `split` | `split` | parent `rejected` (reason `split`), children created in `normalized` |
| Verdict `not-data` with confidence at or above `autoReject` | `not-data` | `rejected` |
| Verdict `not-data` below `autoReject` | `ambiguous` | `awaiting-answer` |

Starting values, **not calibrated** (no measurement exists; they are settings of the definition, not
constants):

| Setting | Start | Meaning |
| --- | --- | --- |
| `autoFit` | 0.85 | Store without asking |
| `margin` | 0.15 | Required lead over the runner-up |
| `ask` | 0.50 | Below this, a candidate is not worth a question |
| `autoReject` | 0.90 | Reject as not data without asking |

A model's stated confidence is not a probability. The numbers become meaningful only after G-E2.

## When a human is asked

A question is created by `intake.decide`, never by the model, in exactly these cases:

1. Ambiguity between valid candidates, or one candidate of middling confidence.
2. Low-confidence `not-data`.
3. The same item returns to `classified` a third time without reaching `ready`, `unfit` or `rejected`
   (a loop guard; the count is in the item's history).
4. The item would be the first record of a type in the namespace and the definition's setting
   `confirmFirstOfType` is on (**Proposed**, off by default).

Every question carries a recommendation (the top candidate) and a deduplication key
([06-human-questions.md](06-human-questions.md)). The answer returns the item to `classified` with the
chosen type as method `declared`, so it passes through the same schema gate.

## Supporting work

- **G-E1. Type descriptions with vectors.** A derived, embedded description per record type
  (title, summary, content, support statement, field names), refreshed when the schema record changes.
  Needed only for shortlisting. The generic derived-document store
  (`src/core/retrieval/contracts.ts:7-25`) is built from relationship assertions, so whether it can hold
  this is **Unverified**.
- **G-E2. A gold set and a shadow mode.** A file of items with their correct outcomes, including items
  that must not fit, and a definition setting `shadow: true` under which `intake.decide` records its
  decision but sends every item to a question. Thresholds are set from the measured agreement. The
  release plan notes that the existing retrieval evaluation has "gold data but no recorded results"
  (`.docs/release-to-github/README.md:52`); intake should not repeat that.
- **Privacy.** Classification sends item content to the configured model provider, and shortlisting
  sends it to the embedding provider (the only one is `src/core/embeddings/OpenRouterEmbeddingProvider.ts`).
  A namespace setting that forbids external calls must route every unsettled item to a question instead.
- **Untrusted content.** An item is data from outside. The classifier has no tools and no workspace
  ([02-work-queue-definitions.md](02-work-queue-definitions.md)), its output is only a proposal, and
  every write is decided by deterministic work.
