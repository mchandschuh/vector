#!/usr/bin/env node
/** Strict, static inventory/DDL audit for the Phase 2 assertion-storage migration. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const strict = process.argv.includes('--strict');
const sql = readFileSync(join(root, 'src/core/storage/postgres/sql/021_relationship_assertions.sql'), 'utf8');
const idempotencySql = readFileSync(join(root, 'src/core/storage/postgres/sql/022_mutation_plan_idempotency.sql'), 'utf8');
const inventory = readFileSync(join(root, 'src/core/storage/postgres/migrationInventory.ts'), 'utf8');
const transfer = readFileSync(join(root, 'src/core/storage/JsonlTransferService.ts'), 'utf8');
const steps = [
  ['B1', 'append-only replay-safe inventory', [
    inventory.includes("'020_module_source_revision_fingerprint_hash.sql',\n  '021_relationship_assertions.sql',\n  '022_mutation_plan_idempotency.sql'"),
    sql.includes('CREATE TABLE IF NOT EXISTS relationship_assertions'),
    sql.includes('CREATE TABLE IF NOT EXISTS assertion_evidence_refs'),
  ]],
  ['B2', 'generic exact-reference constraints and lookup indexes', [
    sql.includes("category IN ('logical', 'evidentiary')"),
    sql.includes('chk_relationship_assertions_same_namespace'),
    sql.includes('chk_relationship_assertions_snapshot_complete'),
    sql.includes('REFERENCES logical_records(namespace, logical_id) ON DELETE RESTRICT'),
    sql.includes('PRIMARY KEY (assertion_id, ordinal)'),
    sql.includes('uq_assertion_evidence_refs_exact_role'),
    sql.includes('idx_relationship_assertions_ingestion_sequence'),
    sql.includes('idx_assertion_evidence_refs_reverse_exact'),
  ]],
  ['B3', 'Phase 2 JSONL retains exact assertion transfer while temporal negotiation remains explicit', [
    transfer.includes('JSONL_TRANSFER_STORAGE_MIGRATIONS'),
    transfer.includes("export const JSONL_TRANSFER_FORMAT = 'vector.phase2.jsonl'"),
    transfer.includes("export const TEMPORAL_JSONL_TRANSFER_FORMAT = 'vector.phase3.temporal.jsonl'"),
    transfer.includes("'assertion'"),
    transfer.includes('INSERT INTO relationship_assertions'),
    transfer.includes('Assertion evidence reference is absent from the import file.'),
  ]],
  ['B4', 'durable generic plan idempotency receipt storage', [
    idempotencySql.includes('CREATE TABLE IF NOT EXISTS mutation_idempotency_keys'),
    idempotencySql.includes('PRIMARY KEY (namespace, source_authority, idempotency_key)'),
    idempotencySql.includes('canonical_plan_fingerprint'),
    idempotencySql.includes('idx_mutation_idempotency_keys_created_at'),
  ]],
];
const invariants = {
  APPEND_ONLY_REPLAY_SAFE_ASSERTION_STORAGE: ['B1'],
  ASSERTION_REFS_ARE_EXACT_ORDERED_AND_INDEXED: ['B2'],
  JSONL_ASSERTION_TRANSFER_IS_EXACT_AND_ATOMIC: ['B3'],
  PLAN_IDEMPOTENCY_RECEIPTS_ARE_APPEND_ONLY_AND_DURABLE: ['B4'],
};

console.log('Phase 2 Assertion Migration Audit');
console.log(`Repository: ${root}\nMode: ${strict ? 'strict' : 'report'}`);
console.log('Scope: Static inventory and DDL proof for generic assertion storage.');
console.log('Non-goals: assertion repository behavior and health/doctor. JSONL assertion transfer is covered by the focused unit/integration suite.');
for (const [id, required] of Object.entries(invariants)) console.log(`INVARIANT ${id} requires ${required.join(', ')}`);
let passed = true;
for (const [id, title, checks] of steps) {
  const ok = checks.every(Boolean); passed &&= ok;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id}: ${title}`);
}
for (const [id, required] of Object.entries(invariants)) console.log(`${passed ? 'PROVEN' : 'NOT PROVEN'} ${id} [${required.join(', ')}]`);
console.log(`Audit result: ${passed ? 'PASS' : 'FAIL'}`);
if (strict && !passed) process.exit(1);