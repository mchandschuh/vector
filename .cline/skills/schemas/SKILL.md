---
name: schemas
description: Mandatory standard for authoring or editing any JSON Schema in this repository - Draft 2020-12, mandatory descriptions, examples for non-obvious values, and Ajv-validated fixtures.
category: [workflow, quality, schemas]
tags: [json-schema, ajv, validation, documentation, examples]
priority: 1.0
auto_load: false
auto_activate: true
metadata:
  importance: critical
  relevance: Applies whenever a JSON Schema file (any *.schema.json, or a schema embedded in a *.definition.json artifact, or an inline schema object such as automation/schemas/*.schema.json) is created or edited.
capabilities:
  - schema authoring
  - mandatory description enforcement
  - example/counter-example authoring
  - Ajv-based schema validation
failure_modes:
  - a property with no description
  - an example that does not validate against its own schema
  - a negative example that is missing or that unexpectedly validates
  - a non-obvious format/pattern documented only by its regex, with no example
  - stale generated schema extracts left out of sync with their source definition
---

# Vector JSON Schema Authoring Standard

Apply this skill whenever you create or edit a JSON Schema in this repository —
a standalone `*.schema.json` file, an embedded `jsonSchema` payload inside a
`*.definition.json` artifact (see `modules/*/schemas/definitions/`), or an
inline schema object passed to `Ajv`/`SchemaValidator` from application code
(e.g. `automation/schemas/*.schema.json`). It is a documentation-and-validation
discipline, not a replacement for the domain-module or process skills.

## 1. Baseline contract

Every schema file/object in this repository must have:

- `"$schema": "https://json-schema.org/draft/2020-12/schema"` — this repository
  standardizes on Draft 2020-12; do not author against an older draft.
- A non-empty `"title"`.
- A non-empty top-level `"description"`.
- `"additionalProperties": false` on every object schema (root and every
  nested `object` in `$defs`) unless a specific, documented reason requires an
  open extension map (e.g. a namespaced `extensions` property whose own
  `description` explains why it is intentionally open).

This mirrors the enforcement already live in
`src/core/schemas/DefinitionArtifactAuditor.ts` (`INCOMPLETE_CORE_SCHEMA_METADATA`
rejects a canonical core record schema missing `$schema`/`title`/`description`)
and the construction pattern in `src/core/schemas/SchemaValidator.ts`
(`Ajv2020`, `allErrors: true`, `strict: false`) that every schema-consuming
class in this repository already follows — use that same Ajv construction
when validating a new schema programmatically; do not introduce a second
JSON Schema validation library.

## 2. Descriptions are mandatory, not optional

**Every property, every `$defs` entry, and every enum-bearing schema must have
its own `"description"`.** This is non-negotiable, independent of how obvious
the property name looks:

- A `$ref` usage still needs its own `"description"` at the point of use when
  the referenced definition's meaning is context-dependent (see
  `core-common-types.schema.json`'s `nonEmptyString` `$ref` uses, each
  annotated at the call site with what that specific field means in that
  specific parent object — the same `$defs` entry means something different
  as a `namespace` versus a `logicalId`).
- A boolean or enum property's description must state what each value/flag
  actually does at runtime, not just restate the property name (compare a bad
  description like `"Force flag."` against a real one like
  `"When true, re-runs steps whose ledger row is already checked instead of
  skipping them."` — see `automation/schemas/orchestrator-config.schema.json`'s
  `stepIteratorTask.force`).
- A schema with no description anywhere is not acceptable even for an
  internal/test-only fixture schema — every fixture used to prove a real
  behavior (e.g. `tests/fixtures/modules/contract-audit/schemas/*.schema.json`)
  still documents its purpose so a future reader does not have to reverse
  it from usage.

## 3. Examples: required whenever the value/format/structure is not obvious

A plain `"type": "string"` or `"type": "boolean"` property with a
self-explanatory name and a description that fully states its meaning does
**not** need an `"examples"` array. Add `"examples"` whenever any of these
apply:

- The value is a **regular expression string** (e.g. an `idPattern` or
  `checkboxPattern` field) — the description states the grammar, but a
  concrete example makes the exact escaping/anchoring unambiguous. See
  `automation/schemas/orchestrator-config.schema.json`'s `idPattern`:
  `"examples": ["^(P5A-\\d+)-", "^(P5B-\\d+)-"]`.
- The value has a **non-obvious structure or template syntax** (e.g. a
  string containing a `{id}`-style placeholder, a path template, or a
  provider-qualified model id like `"minimax/minimax-m3"`).
- The value is an **enum or closed set of provider/model/tool identifiers**
  whose valid members are not self-evident from the property name alone.
- The property is an **object or array whose shape only becomes clear from a
  worked instance** — provide a full positive example at the schema (or
  `$defs` entry) level, not just per-property, when a reader needs to see
  several fields together to understand the contract (see every
  `core-record-*.schema.json` file's top-level `"examples"` array, each a
  complete, realistic record payload).
- The schema has **conditional validation** (`if`/`then`, `anyOf`, `oneOf`)
  whose branching is not obvious from reading the keywords alone — give at
  least one example per branch.

Do **not** add an example that merely repeats the property name as a string
value (e.g. `"examples": ["someString"]` for a freeform `title` field) — a
low-value example is noise, not documentation. Only add examples where they
resolve real ambiguity.

## 4. Negative examples for anything with real rejection behavior

Any schema whose validation is expected to reject realistic bad input
(a closed `enum`, a required-field combination via `anyOf`/`oneOf`/`if`-`then`,
a `pattern`/`format` constraint, or `additionalProperties: false` guarding
against a plausible typo/extra key) should carry at least one entry in an
`"x-negativeExamples"` array (this repository's established convention — see
every `core-record-*.schema.json`/`*.definition.json` file) with this shape:

```json
{
  "name": "short stable identifier for this rejection case",
  "data": { "...": "the exact input that must fail" },
  "reason": "why this input is rejected, in terms of which keyword fires"
}
```

`x-negativeExamples` is a vendor extension (the `x-` prefix), not a standard
JSON Schema keyword — it will not itself be validated by Ajv, so a
schema-authoring change must include a companion executable check (a fixture
test, or an audit script) that actually runs each negative example's `data`
through the real validator and asserts it fails for the stated `reason`, the
same way `DefinitionArtifactAuditor.validateExamples()` does for the core
canonical schemas and `automation/test/orchestrator_test.js`'s config
fail-closed steps do for `automation/schemas/orchestrator-config.schema.json`.
A negative example that is never actually run against the schema is
undocumented aspiration, not proof.

## 5. Keep generated/embedded schema copies in sync

Some schemas exist in more than one place by design (an embedded
`jsonSchema` inside a `*.definition.json` artifact, plus a generated
sibling `*.schema.json` extract — see `scripts/generate_core_schema_extracts.js`
and `DefinitionArtifactAuditor`'s `CORE_SCHEMA_EXTRACT_STALE` check). When you
edit the embedded source, regenerate the extract in the same commit
(`npm run generate:core-schema-extracts` where applicable) — never hand-edit
a generated extract independently of its source.

## 6. Agent checklist

1. Confirm `$schema` is the Draft 2020-12 URI, and `title`/`description` are
   both non-empty.
2. Confirm every property (including every `$defs` entry and every `$ref`
   usage at its call site) has its own non-empty `description`.
3. Confirm every object schema sets `additionalProperties: false` unless an
   open extension map is intentional and its own description says so.
4. Add `"examples"` for any regex, template-string, non-obvious enum, or
   multi-field object whose shape is not self-evident — skip it for plain,
   self-explanatory scalars.
5. Add `"x-negativeExamples"` for any real rejection behavior (closed enum,
   conditional-required combination, pattern/format constraint,
   `additionalProperties: false` guard), each with `name`/`data`/`reason`.
6. Write or extend an executable check (fixture test or audit script) that
   validates the schema's own positive examples pass and negative examples
   fail, using the repository's existing `Ajv2020`/`allErrors: true`/
   `strict: false` construction — do not hand-verify examples only by
   eyeballing them.
7. If this schema has a generated extract or catalog derived from it,
   regenerate it in the same commit and confirm the corresponding `--check`
   script (e.g. `npm run check:core-schema-extracts`,
   `npm run check:module-catalog`) still passes.
8. Update any README/skill documentation that describes this schema's shape
   (e.g. `automation/README.md`'s "Keeping the orchestrator config schema up
   to date" section) in the same commit.
