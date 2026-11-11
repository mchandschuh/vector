# B0019-01 — Define the structured qualified record-version contract

## Contract

Use `{ namespace, logicalId, recordId, version }` for every requirement-author record reference
passed through tool calls. The shape is closed JSON, version is a positive integer, and exact
tuple equality is required for host authorization.

The prompt context must declare the common namespace and expose exact allowed reference objects.

## Evidence

Module unit tests must prove positive structured references and reject strings, missing versions,
wrong namespaces, wrong record IDs, and wrong versions.

Evidence: `0dba4aa` added the reusable structured reference contract and validator. The focused
module suite passed 31 tests, including structured positive and negative cases.