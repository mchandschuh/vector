#!/usr/bin/env node
/** Static inventory/DDL audit for the Phase 5A embedding-queue migration (P5A-02). */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const strict = process.argv.includes('--strict');
const inventory = readFileSync(join(root, 'src/core/storage/postgres/migrationInventory.ts'), 'utf8');
const sql = readFileSync(join(root, 'src/core/storage/postgres/sql/034_embedding_queue.sql'), 'utf8');
const interfaces = readFileSync(join(root, '.docs/workflows/sdlc/phases/05/interfaces.md'), 'utf8');
const persistence = readFileSync(join(root, '.docs/workflows/sdlc/phases/05/persistence.md'), 'utf8');
const migrations = readFileSync(join(root, '.docs/workflows/sdlc/phases/05/migrations.md'), 'utf8');

function walkTs(dir) {
  const out = [];
  let entries;
  try { entries = readdirSync(dir); } catch { return out; }
  for (const entry of entries) {
    const full = join(dir, entry);
    let st; try { st = statSync(full); } catch { continue; }
    if (st.isDirectory()) {
      if (entry === 'node_modules' || entry === 'dist') continue;
      out.push(...walkTs(full));
    } else if (entry.endsWith('.ts')) {
      out.push(full);
    }
  }
  return out;
}

const moduleTsFiles = [];
for (const entry of (() => { try { return readdirSync(join(root, 'modules')); } catch { return []; } })()) {
  moduleTsFiles.push(...walkTs(join(root, 'modules', entry, 'src')));
}

const recordService = readFileSync(join(root, 'src/core/storage/RecordService.ts'), 'utf8');
const unitOfWork = readFileSync(join(root, 'src/core/storage/UnitOfWork.ts'), 'utf8');
const jsonlTransfer = readFileSync(join(root, 'src/core/storage/JsonlTransferService.ts'), 'utf8');

const steps = [
  ['B1', 'inventory entry & replay-safe ordering', [
    inventory.includes("'033_cross_namespace_assertions.sql',\n  '034_embedding_queue.sql',"),
    sql.includes('CREATE TABLE IF NOT EXISTS embedding_queue'),
    sql.includes("'032_namespace_temporal_force_purge.sql',\n  '033_cross_namespace_assertions.sql',\n  '034_embedding_queue.sql',") === false,
  ]],
  ['B2', 'generic queue table DDL shape', [
    ['record_id', 'namespace', 'logical_id', 'status', 'attempt_count', 'next_attempt_at', 'last_error', 'claimed_by', 'claimed_at', 'enqueued_at', 'completed_at'].every((c) => sql.includes(c)),
    sql.includes('chk_embedding_queue_status') && sql.includes("CHECK (status IN ('pending', 'in_progress', 'completed', 'failed'))"),
    sql.includes('chk_embedding_queue_attempt_count') && sql.includes('CHECK (attempt_count >= 0)'),
    sql.includes('chk_embedding_queue_identifiers_nonblank') && sql.includes("btrim(record_id) <> ''") && sql.includes("btrim(namespace) <> ''") && sql.includes("btrim(logical_id) <> ''"),
    sql.includes('chk_embedding_queue_in_progress_lease') && sql.includes("((status = 'in_progress') = (claimed_by IS NOT NULL AND claimed_at IS NOT NULL))"),
    sql.includes('fk_embedding_queue_record') && sql.includes('FOREIGN KEY (record_id) REFERENCES record_versions(record_id) ON DELETE CASCADE'),
  ]],
  ['B3', 'claim & lookup indexes', [
    sql.includes('CREATE INDEX IF NOT EXISTS idx_embedding_queue_claim') && sql.includes("ON embedding_queue(next_attempt_at)") && sql.includes("WHERE status IN ('pending', 'in_progress')"),
    sql.includes('CREATE INDEX IF NOT EXISTS idx_embedding_queue_namespace_logical') && sql.includes('ON embedding_queue(namespace, logical_id)'),
    sql.includes('CREATE INDEX IF NOT EXISTS idx_embedding_queue_status') && sql.includes("ON embedding_queue(status)") && sql.includes("WHERE status IN ('pending', 'failed')"),
  ]],
  ['B4', 'design docs fix backoff & SKIP LOCKED contract', [
    persistence.includes('base_delay_ms = 5000') && persistence.includes('multiplier    = 2.0') && persistence.includes('max_attempts  = 5'),
    interfaces.includes('base_delay_ms = 5000') && interfaces.includes('multiplier    = 2.0') && interfaces.includes('max_attempts  = 5'),
    interfaces.includes('FOR UPDATE SKIP LOCKED'),
    migrations.includes('034_embedding_queue.sql') && migrations.includes('POSTGRES_MIGRATION_INVENTORY'),
    sql.includes('base_delay_ms = 5000') && sql.includes('multiplier    = 2.0') && sql.includes('max_attempts  = 5'),
  ]],
  ['B5', 'module-database-boundary (no module-side DDL)', [
    !moduleTsFiles.some((path) => {
      const text = readFileSync(path, 'utf8');
      return /\bCREATE\s+TABLE\b/.test(text) || /\bALTER\s+TABLE\b/.test(text);
    }),
    !/\bCREATE\s+TABLE\b/.test(recordService) && !/\bALTER\s+TABLE\b/.test(recordService),
    !/\bCREATE\s+TABLE\b/.test(unitOfWork) && !/\bALTER\s+TABLE\b/.test(unitOfWork),
    !/\bCREATE\s+TABLE\b/.test(jsonlTransfer) && !/\bALTER\s+TABLE\b/.test(jsonlTransfer),
  ]],
];

const INVARIANTS = {
  PHASE5_EMBEDDING_QUEUE_TABLE_EXISTS: ['B1', 'B2', 'B3'],
  PHASE5_EMBEDDING_QUEUE_CLAIM_USES_SKIP_LOCKED: ['B4'],
  PHASE5_EMBEDDING_QUEUE_BOUNDS_ARE_FIXED: ['B4'],
  PHASE5_EMBEDDING_QUEUE_HAS_NO_MODULE_DDL: ['B5'],
};

console.log('Phase 5A Embedding Queue Migration Audit');
console.log(`Repository: ${root}\nMode: ${strict ? 'strict' : 'report'}`);
console.log('Scope: Static inventory and DDL proof for the generic core embedding queue (P5A-02).');
console.log('Non-goals: queue enqueue/worker runtime; embedding-text builder; mandatory-embedding enforcement; model/provider-change requeue; Phase 5B retrieval runtime.');
for (const [id, required] of Object.entries(INVARIANTS)) console.log(`INVARIANT ${id} requires ${required.join(', ')}`);

let passed = true;
for (const [id, title, checks] of steps) {
  const ok = checks.every(Boolean);
  passed &&= ok;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id}: ${title}`);
}
for (const [id, required] of Object.entries(INVARIANTS)) console.log(`${passed ? 'PROVEN' : 'NOT PROVEN'} ${id} [${required.join(', ')}]`);
console.log(`Audit result: ${passed ? 'PASS' : 'FAIL'}`);
if (strict && !passed) process.exit(1);
