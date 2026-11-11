# Phase 1 JSONL transfer baseline

`vector export --file <path>` produces `vector.phase1.jsonl`, version `1`: one header
line followed by deterministic typed `record`, `module`, `definition`, and direct
`relationship` lines. Records are immutable `record_versions` ordered by logical ID and
version; installations, active definitions, and direct resolved/historical edges are
ordered by their durable identifiers. The export retains IDs, versions, policy rows,
schema provenance, and captured endpoint provenance.

`vector import --file <path>` accepts only one complete file for exactly one namespace.
It parses the full file, checks the format, namespace, imported module availability and
version, schema-record references, definition owner availability, and relationship
endpoint/definition provenance before its single write transaction. Those availability
checks are repeated inside the transaction. Invalid JSONL or failed validation starts no
write transaction; any later duplicate/constraint failure rolls back the entire file.
The importer never accepts unresolved legacy or lineage edges. Imported installation
metadata is upserted only after its exact active trusted source was already available;
immutable record, definition, and relationship identity collisions fail closed.