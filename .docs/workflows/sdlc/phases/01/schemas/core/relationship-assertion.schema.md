# `relationship-assertion` Core Schema

The canonical, installable JSON Schema 2020-12 contract is embedded in
[`core-record-relationship-assertion.definition.json`](../../../../../../modules/core/schemas/definitions/records/core-record-relationship-assertion.definition.json).

It provides a closed assertion envelope with exact qualified immutable endpoint and
policy-version references, evidence/snapshot array shapes, status and confidence enums,
and executable positive/negative examples. It intentionally validates record shape only:
endpoint existence, selected-policy compatibility, and lifecycle transitions remain
transactional service concerns.
