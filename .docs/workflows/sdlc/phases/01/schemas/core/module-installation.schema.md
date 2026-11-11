# `module-installation` Core Schema

The canonical, installable JSON Schema 2020-12 contract is embedded in
[`core-record-module-installation.definition.json`](../../../../../../modules/core/schemas/definitions/records/core-record-module-installation.definition.json).

Its adjacent `.schema.json` file is a generated review extract. Run
`npm run generate:core-schema-extracts` after changing the definition, and
`npm run check:core-schema-extracts` in verification. The contract closes its envelope
and payload, treats source locations as provenance rather than identity or authorization,
and includes executable valid/invalid examples audited before installation.
