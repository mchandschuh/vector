# `relationship-type-definition` Core Schema

The canonical, installable JSON Schema 2020-12 contract is embedded in
[`core-record-relationship-type-definition.definition.json`](../../../../../../modules/core/schemas/definitions/records/core-record-relationship-type-definition.definition.json).

The generated `.schema.json` extract is non-authoritative. The schema models the
selector-safe default-versus-named-policy union, complete endpoint/cardinality/required
rule objects, core lifecycle enums, and namespaced extension points. Graph semantics,
owner authorization, and projection ownership remain service validation. Positive and
negative contract examples are validated by `npm run audit:definitions`.
