# B0055 — Add the personal domain module with the note record type
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Add a new trusted Vector domain module named `personal` with exactly one durable
record type named `note`.

The module represents normalized personal knowledge. It does not represent the
raw data-intake boundary. Intake and personal knowledge are deliberately separate
domains:

```text
external files/messages/transcripts/other inputs
    ↓
future intake domain
    ↓
normalized domain records
    ↓
personal module: note
```

B0055 prepares and scopes the implementation of the final `personal.note` slice;
it does not create an intake module or claim that intake-to-note materialization
exists.

## Current gap

Vector already provides generic versioned records, namespaces, schema validation,
search, relationships, module loading, and module installation. The repository does
not yet contain a small personal domain module that gives normalized personal notes
an explicit governed logical type.

Adding intake concepts directly to the personal module would conflate two different
responsibilities:

- intake receives and preserves heterogeneous or unstructured input, source forms,
  ingestion provenance, normalization state, and future extraction candidates;
- personal owns durable personal-knowledge vocabulary and records.

B0055 preserves that boundary by adding only the personal vocabulary root.

## Scope

B0055 will implement one independently deliverable module slice:

- module ID `personal`;
- module release version `1.0.0`;
- one record logical type `note`;
- one module-owned record schema definition for `note`;
- a trusted `vdbDomainModule` entrypoint;
- a module catalog containing exactly the enabled `note` record definition;
- colocated unit/integration coverage as appropriate;
- generic Vector CLI usage through the existing record and module commands.

The intended initial CLI is the existing generic surface:

```bash
vector namespace create personal \
  --description "Personal knowledge records"

vector module install personal \
  --namespace personal \
  --expected-version 1.0.0

vector add \
  --namespace personal \
  --type note \
  --title "A note" \
  --content "Normalized personal knowledge."
```

B0055 does not add a `personal note create` or `personal note capture` command.
The generic `vector add --type note` path is the initial proof that a domain module
can contribute a record schema without a module-specific core branch or custom
command surface.

## Domain boundary

### Personal module owns

- the meaning and schema of a normalized personal `note`;
- note-specific validation and documentation;
- the `personal` module catalog and runtime contribution;
- module-local tests and fixtures.

### A future intake domain owns

- raw/unstructured input envelopes;
- source/input format and adapter metadata;
- imported files, messages, transcripts, and captures;
- ingestion provenance and normalization state;
- extraction candidates and source-span observations;
- intake-to-domain materialization policy.

### Explicitly not modeled by B0055

- extraction, categorization, labeling, or linking;
- first-class tag/label/concept/entity records;
- source records or source adapters;
- cross-module relationships;
- note-to-note relationships;
- embeddings or custom retrieval behavior;
- agent/workflow/queue integration;
- personal projects, tasks, goals, journal entries, health, finance, or other
  personal-life subdomains;
- privacy, retention, mobile, notification, or synchronization policy.

Generic Vector record metadata and tags remain available through the core platform,
but B0055 does not define a personal taxonomy or promote generic tags into a
personal-domain record type.

## Module contract

The implementation must remain under:

```text
/home/michael/src/personal/vector/modules/personal/
```

Expected artifacts are:

```text
modules/personal/
├── index.mjs
├── module-catalog.json
├── schemas/
│   └── definitions/
│       └── records/
│           └── personal-record-note.definition.json
└── tests/
    ├── unit/
    └── integration/
```

The module must contribute no PostgreSQL migration and must not require a change
under `/home/michael/src/personal/vector/src/core/`.

The `note` schema must reuse the standard Vector record envelope and remain
intentionally small. The implementation step must resolve the exact required
content/payload shape against the generic record contract; it must not invent
intake fields such as `source`, `ingestionStatus`, `extractedFrom`, `confidence`,
or `classification`.

## Numbered delivery plan

| Commit | Purpose | Scope | Required validation | Status |
| --- | --- | --- | --- | --- |
| B0055-C01 | Define the personal/intake boundary and the one-step implementation contract. | `.docs/bugfixes/B0055/**`; `.docs/current-task/{todo,notes,review}.md` | Documentation structure/boundary review; link/path review; `git diff --check`; exact staged scope | proven by this commit |
| B0055-C02 | Add the trusted `personal` module and its single `note` record schema. | `modules/personal/**` plus required generic catalog/test artifacts and implementation dossier | Focused module tests; schema/definition audit; module catalog check; module runtime audit; generic CLI persistence/teardown exercise; full relevant checks | implementation complete; runtime evidence limited |

B0055-C01 is preparation only. It does not add runtime capability.

## Required evidence for implementation

The B0055-C02 implementation must prove, at the applicable evidence tiers:

1. the module entrypoint is trusted-loadable;
2. the catalog contains exactly one enabled `note` record definition;
3. the module installs into a disposable namespace;
4. `vector add --namespace <fixture> --type note` persists a valid note;
5. the note is retrievable and versionable through generic Vector services;
6. invalid note input is rejected without persistence;
7. no intake-specific fields or behaviors are exposed by the personal module;
8. no module-specific production branch was added to `src/core`;
9. the module and generated fixtures are removed and independently verified absent.

Required operator validation must use a newly started disposable PostgreSQL fixture
and explicit database arguments according to the repository audit convention.

## Status and follow-up

B0055-C02 implementation is complete for the module artifacts and focused static/unit
evidence. Fresh PostgreSQL module-runtime, generic CLI persistence, rejected-write
read-after-rejection, and teardown evidence remain to be run with explicit disposable
database arguments.

An intake-domain design must be tracked separately and must not be smuggled into
B0055 through schema extensions, source fields, extraction metadata, or generic
relationship definitions.