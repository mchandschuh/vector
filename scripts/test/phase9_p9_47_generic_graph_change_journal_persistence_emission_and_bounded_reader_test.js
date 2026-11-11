#!/usr/bin/env node
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
import { randomUUID } from 'node:crypto';
import { PostgresGraphChangeJournal } from '../../src/core/journal/GraphChangeJournal.ts';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { RecordService } from '../../src/core/storage/RecordService.ts';
import { RelationshipService } from '../../src/core/storage/RelationshipService.ts';
import { DefaultIdGenerator } from '../../src/core/ids/DefaultIdGenerator.ts';
import { SystemClock } from '../../src/core/contracts/Clock.ts';

const strict = process.argv.includes('--strict');
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const namespace = `p947_${suffix}`;
const config = { provider: 'postgresql', database: { host: auditDatabase.host, port: Number(auditDatabase.port), database: auditDatabase.database, user: auditDatabase.user, password: auditDatabase.password, ssl: auditDatabase.ssl }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'error', format: 'text' }, modules: { trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] }, resolvedAt: new Date(), cwd: process.cwd() };
const failures = [];
const check = async (name, fn) => { try { await fn(); console.log(`PASS ${name}`); } catch (error) { failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`); console.log(`FAIL ${name}`); } };
let storage;

console.log('P9-47 Generic Graph-Change Journal Audit');
console.log(`Scope: disposable PostgreSQL namespace ${namespace}; migration, atomic emission, bounded contiguous reads, rollback, and teardown.`);
console.log('Non-goals: activation/cursor, target discovery, readiness, queueing, context, session execution, normalization, materialization, and live providers.');

try {
  storage = new PostgresStorageProvider(config);
  await storage.migrate();
  await storage.execute('INSERT INTO namespaces(name) VALUES($1) ON CONFLICT DO NOTHING', [namespace]);
  const journal = new PostgresGraphChangeJournal(storage);
  const ids = new DefaultIdGenerator();
  const clock = new SystemClock();
  const records = new RecordService(storage, ids, clock, undefined, undefined, undefined, undefined, undefined, journal);
  const relationships = new RelationshipService(storage, ids, clock, journal);

  await check('P9_47_I1 record create/update emission is ordered and payload-free', async () => {
    const created = await records.create({ namespace, logicalType: 'synthetic-work', logicalId: `work.${suffix}`, payload: { value: 1 } });
    const updated = await records.update(created.logicalId, { expectedVersion: 1, payload: { value: 2 } }, namespace);
    const result = await journal.readContiguous({ namespace, afterSequence: 0n, limit: 10 });
    if (result.rows.length < 2 || result.rows[0].kind !== 'record-created' || result.rows[1].kind !== 'record-version-created' || result.throughSequence !== result.rows.at(-1).sequence) throw new Error('record journal sequence/emission invalid');
    const raw = await storage.query('SELECT record_ref, relationship, causation FROM graph_change_journal WHERE namespace = $1 ORDER BY sequence', [namespace]);
    if (raw.some((row) => row.relationship !== null || JSON.stringify(row).includes('value'))) throw new Error('journal copied payload or wrong relationship data');
    if (updated.version !== 2) throw new Error('record update did not create version 2');
  });

  await check('P9_47_I2 relationship emission uses the same generic journal', async () => {
    const source = await records.create({ namespace, logicalType: 'synthetic-work', logicalId: `source.${suffix}`, payload: { value: 1 } });
    const target = await records.create({ namespace, logicalType: 'synthetic-work', logicalId: `target.${suffix}`, payload: { value: 1 } });
    const relationship = await relationships.create({ category: 'logical', relationshipType: 'dependsOn', fromRefType: 'record', fromRefId: source.recordId, toRefType: 'record', toRefId: target.recordId }, namespace, 'p947');
    const result = await journal.readContiguous({ namespace, afterSequence: 0n, limit: 20 });
    if (!result.rows.some((row) => row.kind === 'relationship-created' && row.relationship?.relationshipId === relationship.relationshipId)) throw new Error('relationship journal row missing');
  });

  await check('P9_47_I3 rollback emits neither semantic nor journal state', async () => {
    const before = await journal.head(namespace);
    try { await storage.withTransaction(async (tx) => { await journal.appendInTransaction(tx, { namespace, transactionId: 'rollback', kind: 'record-created', recordRef: { namespace, logicalId: 'rollback', recordId: 'rollback-v1', version: 1 } }); throw new Error('injected rollback'); }); } catch (error) { if (!(error instanceof Error) || error.message !== 'injected rollback') throw error; }
    if ((await journal.head(namespace)) !== before) throw new Error('rolled-back journal row survived');
  });

  await check('P9_47_I4 bounded reader and head are operator-visible without deferred runtime', async () => {
    const head = await journal.head(namespace);
    const bounded = await journal.readContiguous({ namespace, afterSequence: 0n, limit: 1 });
    if (head < bounded.throughSequence || bounded.rows.length > 1) throw new Error('bounded head/read contract invalid');
  });
} finally {
  if (storage) {
    await storage.execute('DELETE FROM graph_change_journal WHERE namespace = $1', [namespace]).catch(() => undefined);
    await storage.execute('DELETE FROM graph_change_journal_heads WHERE namespace = $1', [namespace]).catch(() => undefined);
    await storage.execute('DELETE FROM namespaces WHERE name = $1', [namespace]).catch(() => undefined);
    await storage.close();
  }
}

console.log(failures.length ? `NOT PROVEN P9-47: ${failures.join('; ')}` : 'PROVEN P9_47_I1 P9_47_I2 P9_47_I3 P9_47_I4');
if (strict && failures.length) process.exit(1);