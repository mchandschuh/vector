# Intake pipeline and item states

> **The v3 design governs.** Where this document differs from the v3 design, [10-intake-and-hot-upgrade.md](10-intake-and-hot-upgrade.md) governs. The replacement decisions are in "Amendments to earlier plans" in [12-integration-review.md](12-integration-review.md). The text below is kept unchanged for its rationale.
>
> **Amendment by the v3 design** (row "01, 03, 05" of "Amendments to earlier plans" in [12-integration-review.md](12-integration-review.md)): Preserve originals, forbid ungoverned fit, use stable output roles and require all mandatory links before publication.

Labels (**Exists**, **Proposed**, **Inferred**, **Unverified**) are defined in [README.md](README.md).
Everything in this document is **Proposed** unless a citation says it exists. Each stage below is carried
out by a work queue definition; [02-work-queue-definitions.md](02-work-queue-definitions.md) gives the
definitions and how the queue runs them.

## What the runtime offers today

| Need | What exists | Source |
| --- | --- | --- |
| Create a record | `CreateRecordInput`: `namespace` (required, no default), `logicalType`, `recordKind`, `title`, `summary`, `content`, `payload`, `metadata`, `tags`, `logicalId` | `src/core/storage/RecordService.ts:53-74` |
| Record kinds | `user`, `system`, `internal`, `imported` | `src/core/storage/postgres/sql/001_init.sql:36` |
| Validation on write | The schema for the type is resolved in the record's namespace, then in `default`; with no schema the record is accepted (`schemaResolution: 'none'`) | `src/core/schemas/SchemaResolver.ts:47-59`, `:68-73` |
| Push paths | `vector add` ("Add a new record to the database"); `vector import` (a complete JSONL export) | `src/commands/add.command.ts:61`, `src/commands/import.command.ts:7` |
| Change feed | Creating a record and creating a version each append a journal change (`record-created`, `record-version-created`) in the same transaction | `src/core/storage/RecordService.ts:632`, `:1045`; `src/core/journal/GraphChangeJournal.ts:4` |
| Embedding | Records of kind `user` and `imported` are queued for embedding; other kinds are not | `src/core/embeddings/EmbeddingQueueWriter.ts:67` |
| Binary storage | None found: no file under `src/` matches `blob`, `attachment` or `bytea` | search on 2026-12-12 |

Nothing named "intake" exists in `src/`. The word appears in the documents only for the earlier SDLC
module's product intake (`.docs/long-term-planning/sdlc_product_discovery_and_audit_traceability.md`).

## Stages

### 0. Submission

`vector intake submit` is an ordinary command module (`src/core/contracts/VdbCommandModule.ts`),
reachable through the CLI and the HTTP command endpoint like every other command. It is the only part of
intake that is not queue work, and it does one thing: it creates an `intake-item` record in state
`submitted`. The journal change of that write is what the queue discovers.

Input:

| Field | Required | Meaning |
| --- | --- | --- |
| `namespace` | yes | Where the item is received and where its record will be created. Intake does not pick a namespace: `CreateRecordInput.namespace` has no default, and module installation is per namespace (`.docs/decisions.md`, D8). |
| `content` or `payload` or `file` | one of them | Text, a JSON object, or a path read by the existing command-file handling (`.docs/decisions.md`, D2). |
| `mediaType` | no | Declared media type of the content. |
| `source` | yes | Who or what submitted it: an authority string and an idempotency key, the pair the runtime already uses for external sources (`src/core/storage/postgres/sql/045_workflow_waits.sql:15-16`). |
| `declaredLogicalType` | no | The submitter's claim about the type. A claim, checked like any other proposal. |
| `hints` | no | Free text for the classifier, for example "this is about my morning routine". |

The record's logical id is derived from `(source.authority, source.idempotencyKey)`, so a repeated
submission finds the existing item and creates nothing. Submission calls no model and no embedding
provider, so it succeeds when those are unavailable.

### 1. Receipt (`intake.receive`, deterministic)

Computes `contentDigest`, the sha256 of the canonical bytes, and looks for another item in the namespace
with the same digest. A duplicate goes to `rejected` with reason `duplicate` and a `duplicateOf`
reference, unless the submitter passed `allowDuplicate`. Everything else goes to `received`.

### 2. Normalization and extraction (`intake.normalize`, deterministic)

Turns what was received into text plus structure, without interpreting it:

- JSON stays JSON; text stays text; a declared media type is checked against the bytes.
- Files that are not text (PDF, images, audio) need extraction, and Vector has no extractor and no binary
  store today. The definition invokes a configured extractor command on the worker (the shell invocation
  of the dispatch refactor allows "any trusted command or script available to the worker",
  `.docs/work-queues/work-queue-dispatch-refactor.md`, "Shell invocation"). The original stays where the
  submitter put it; the item stores `metadata.originalRef` and the extracted text. Storing originals
  inside Vector is an open question in [07-roadmap.md](07-roadmap.md).
- An item over the size bound, or with no usable text or structure, goes to `rejected` with a reason.
- One submission may hold several things (a meeting note with three decisions). Normalization does not
  split it. Splitting is a classification outcome, because only the classifier can tell.

### 3. Classification (`intake.match`, deterministic; `intake.classify`, agentic)

### 4. Fit decision (`intake.decide`, deterministic)

Both are described in [03-classification-and-fit.md](03-classification-and-fit.md). The decision is one
of `fit`, `ambiguous`, `no-fit`, `split`, `not-data`.

### 5. Holding and resuming (`intake.gap-match`, `intake.gap-plan`, `intake.gap-file`, `intake.gap-observe`, `intake.resume`)

Described in [04-vocabulary-gap.md](04-vocabulary-gap.md). A held item has no domain record, is not in
the queue and holds no lease.

The hold ends without a person: `intake.gap-file` files a request in the module repository that should
own the vocabulary; the module release loop (nine `module.*` definitions,
[09-module-release-loop.md](09-module-release-loop.md)) notices the completed work, fetches the released
commit, verifies it, installs it into the running instance and confirms it; `intake.gap-observe` then
marks the gap covered and `intake.resume` returns the items to `normalized`.

### 6. Persistence (`intake.persist`, deterministic)

For a `fit`, one mutation plan (`MutationPlan`, `src/core/mutations/contracts.ts:46`) creates the domain
record and its provenance edge together:

- the record: `logicalType` from the decision, `payload` the extracted payload, `recordKind: 'imported'`
  so that it is embedded (`EmbeddingQueueWriter.ts:67`), `metadata.intake` with the item's logical id and
  version;
- the edge from the new record to the intake item ([05-linking.md](05-linking.md), step 1).

The write goes through `RecordService`, so the registered schema validates it again
(`RecordService.ts:329-350`) and a module's validators run inside the write transaction
(`.docs/decisions.md`, D7). A validation failure at this point is a defect of the fit decision: the item
returns to `normalized` with the error recorded in its history, and the next classification is told what
failed.

The plan's idempotency key (`MutationPlanIdempotency`, `src/core/mutations/contracts.ts:35`) is the
intake item's logical id and the version that carried the decision, so a retried attempt creates nothing
twice.

### 7. Linking (`intake.link-find`, `intake.link-judge`, `intake.link-apply`)

Described in [05-linking.md](05-linking.md).

### 8. Human questions (`intake.question-apply`, deterministic)

Described in [06-human-questions.md](06-human-questions.md).

## The `intake-item` record

A core record type, added to `modules/core/module-catalog.json` beside `module-installation` and
`relationship-assertion`, with `recordKind: 'internal'` as `semantic-link-proposal` uses
(`src/core/retrieval/SemanticLinkProposalService.ts:109`). Internal records are not embedded
(`EmbeddingQueueWriter.ts:67`).

Payload:

```jsonc
{
  "state": "submitted",
  "source": { "authority": "cli:operator", "idempotencyKey": "2026-12-12T09:14:03Z-1" },
  "contentDigest": null,       // set by intake.receive
  "mediaType": "text/markdown",
  "declaredLogicalType": null,
  "hints": null,
  "parent": null,              // the item this one was split from
  "classification": null,      // candidates, method (declared | rule | model), model, rationale
  "decision": null,            // outcome, logicalType, schema reference, extracted payload
  "hold": null,                // { "reason": "vocabulary-gap" | "question", "ref": … }
  "persisted": null,           // exact reference of the created record version
  "linking": null,             // edges created, proposals created, orphan flag
  "history": []                // one line per transition: at, from, to, by (definition id), reasonCode
}
```

`content` holds the normalized text. The original payload, when it was JSON, is kept under
`payload.original`.

Each transition is one `RecordService.update` with `expectedVersion`, as
`SemanticLinkProposalService.reject` does (`SemanticLinkProposalService.ts:126`). The queue already
allows one active queue entry and one active attempt per exact target
(`uq_workflow_queue_active_target`, `038_workflow_readiness_projection.sql:62`;
`uq_workflow_attempt_active_target`, `039_workflow_attempt_leases.sql:47`); the version check is the
second guard.

## States

```text
submitted ─> received ─> normalized ─> classified ─┬─> ready ─> persisted ─> link-candidates ─> link-judged ─> linked
    │            │           ^  │                  ├─> awaiting-answer ─(answer)─> classified
    v            v           │  v                  ├─> unfit ─> held ─(gap covered)─> normalized
 rejected     rejected       │ needs-model ────────┘
                             └──── resume, reopen, failed persistence
```

| State | Written by | Meaning | Next definition |
| --- | --- | --- | --- |
| `submitted` | `vector intake submit` | Stored as given | `intake.receive` |
| `received` | `intake.receive` | Digest computed, not a duplicate | `intake.normalize` |
| `normalized` | `intake.normalize`, `intake.resume` | Text and structure available | `intake.match` |
| `needs-model` | `intake.match` | No declared type and no rule decided it | `intake.classify` |
| `classified` | `intake.match`, `intake.classify`, `intake.question-apply` | Candidates and an extracted payload recorded | `intake.decide` |
| `ready` | `intake.decide` | One type chosen, payload validated against its schema | `intake.persist` |
| `awaiting-answer` | `intake.decide` | A `human-question` is open for this item | none, until the question is answered |
| `unfit` | `intake.decide` | No installed vocabulary fits | `intake.gap-match` |
| `held` | `intake.gap-match` | Linked to a `vocabulary-gap`; the gap, not the item, moves through request, release and installation | none, until `intake.resume` |
| `persisted` | `intake.persist` | The domain record exists with its provenance edge | `intake.link-find` |
| `link-candidates` | `intake.link-find` | Candidate edges that need judgment are recorded | `intake.link-judge` |
| `link-judged` | `intake.link-judge` | Each candidate has a verdict and a confidence | `intake.link-apply` |
| `linked` | `intake.link-find` (no candidates), `intake.link-apply` | Linking finished; open link proposals may remain | terminal |
| `rejected` | `intake.receive`, `intake.normalize`, `intake.decide`, a human | Not stored as domain data | terminal; `vector intake reopen` writes `normalized` |
| `failed` | any definition, after its bounded retries | The stage could not complete | `vector intake retry` writes the state before the failure |

Rules:

1. `held` and `awaiting-answer` never time out into persistence. An item is stored in a vocabulary only
   through `ready`.
2. A `split` decision moves the parent to `rejected` with reason `split` and creates one child item per
   part in state `normalized`, each with `parent` set. Each child's creation is its own journal change,
   so the queue discovers the children one by one.
3. Re-classification always starts from the stored normalized content, never from an earlier model
   output.
4. Nothing is deleted. A rejected or failed item stays readable with its history.

## Commands for people (all Proposed)

| Command | Purpose |
| --- | --- |
| `vector intake submit` | Submission |
| `vector intake list [--state …]` | Items by state, oldest first |
| `vector intake show --item <id>` | One item with its history, classification, decision and hold |
| `vector intake assign --item <id> --logical-type <type>` | A human sets the type: writes `normalized` with `declaredLogicalType`, so the payload is still extracted and validated |
| `vector intake reject --item <id> --reason <text>` | A human rejects the item |
| `vector intake retry` / `reopen` | Leave `failed` or `rejected` |
| `vector module source list` / `show` / `pause` / `resume` | The module repositories Vector installs from; `pause` stops automatic installation for one |
| `vector module source observe --module <id>` | The wake-up: read that repository now |
| `vector module release list` / `show` | Releases and where each is in the loop |

Each write command only creates a record version; the queue does the rest. Each follows the help standard
of the repository's commands and declares an `authorityClass`
(`src/core/contracts/VdbCommandModule.ts:30`).
