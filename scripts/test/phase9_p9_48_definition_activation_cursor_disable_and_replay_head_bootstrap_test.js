#!/usr/bin/env node
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
/** Strict sourced PostgreSQL/operator audit for P9-48 activation and cursor state. */
import { createHash, randomUUID } from 'node:crypto';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { PostgresAgentWorkActivationRepository, AgentWorkActivationService, PostgresAgentWorkReleaseResolver, AgentWorkActivationConflictError, AgentWorkActivationUnavailableError } from '../../src/core/agentWork/activation.ts';

const strict = process.argv.includes('--strict');
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const namespace = `p948_${suffix}`;
const digest = (value) => `sha256:${createHash('sha256').update(value).digest('hex')}`;
const config = {
  provider: 'postgresql',
  database: { host: auditDatabase.host, port: Number(auditDatabase.port), database: auditDatabase.database, user: auditDatabase.user, password: auditDatabase.password, ssl: auditDatabase.ssl },
  embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 },
  logging: { level: 'error', format: 'text' },
  modules: { trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] },
  resolvedAt: new Date(), cwd: process.cwd(),
};
const release = { moduleId: 'synthetic-agent-work', moduleVersion: '1.0.0', sourceIntegrity: digest('synthetic-release'), releaseAvailability: 'resident-until-drained' };
const descriptor = { definitionId: 'synthetic.agent-work-definition', definitionVersion: '1.0.0', descriptorDigest: digest('synthetic-descriptor'), moduleRelease: release };
const now = '2026-09-24T00:00:00.000Z';
const failures = [];
const check = async (name, fn) => { try { await fn(); console.log(`PASS ${name}`); } catch (error) { failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`); console.log(`FAIL ${name}`); } };
let storage;

console.log('P9-48 Definition Activation/Cursor/Disable/Replay-Head Audit');
console.log(`Scope: disposable PostgreSQL namespace ${namespace}; activation migration, exact release, bounded bootstrap, cursor CAS, disable state, rollback, and teardown.`);
console.log('Non-goals: target discovery, Workflow target/readiness bridge, queueing, context, sessions, dispatch, materialization, live providers, and module-private DDL.');

try {
  storage = new PostgresStorageProvider(config);
  await storage.migrate();
  await storage.execute('INSERT INTO namespaces(name) VALUES($1) ON CONFLICT DO NOTHING', [namespace]);
  await storage.execute(`INSERT INTO installed_modules (namespace, module_id, installation_logical_id, module_version, source_kind, source_location, canonical_source_location, entrypoint, source_integrity, api_version, status, installation_fingerprint, configuration, installed_at, installed_by, updated_at) VALUES ($1,$2,$3,$4,'local-path','/synthetic','/synthetic','index.mjs',$5,1,'active','synthetic', '{}'::jsonb, NOW(),'audit',NOW())`, [namespace, release.moduleId, `install_${suffix}`, release.moduleVersion, release.sourceIntegrity]);
  await storage.withTransaction(async (tx) => { await tx.execute('INSERT INTO graph_change_journal_heads(namespace, next_sequence) VALUES ($1, $2) ON CONFLICT DO NOTHING', [namespace, '4']); for (const sequence of ['1', '2', '3']) await tx.execute('INSERT INTO graph_change_journal(sequence, namespace, transaction_id, committed_at, kind, record_ref) VALUES ($1,$2,$3,$4,$5,$6::jsonb)', [sequence, namespace, `tx-${sequence}`, now, 'record-created', JSON.stringify({ namespace, logicalId: `input-${sequence}`, recordId: `input-${sequence}`, version: 1 })]); });
  const repository = new PostgresAgentWorkActivationRepository(storage);
  const service = new AgentWorkActivationService(storage, repository, new PostgresAgentWorkReleaseResolver(storage), () => now);

  await check('P9_48_I1 exact activation identity and current-head cursor', async () => {
    const activation = await service.activate({ namespace, descriptor, bootstrapPolicy: { mode: 'from-current-head' } });
    const cursor = await service.getCursor(namespace, descriptor.definitionId, activation.activationGeneration);
    if (activation.activationGeneration !== 1 || activation.state !== 'active' || activation.moduleRelease.sourceIntegrity !== release.sourceIntegrity || cursor?.committedHighWaterMark !== 3n) throw new Error('activation identity or current head cursor mismatch');
  });

  await check('P9_48_I2 scan-current rejection and bounded from-sequence bootstrap', async () => {
    try { await service.activate({ namespace, descriptor: { ...descriptor, definitionId: 'synthetic.scan-current' }, bootstrapPolicy: { mode: 'scan-current' } }); throw new Error('scan-current accepted'); } catch (error) { if (!(error instanceof Error) || !error.message.includes('AGENT_WORK_ACTIVATION_CONTRACT_INVALID')) throw error; }
    const bounded = await service.activate({ namespace, descriptor: { ...descriptor, definitionId: 'synthetic.bounded' }, bootstrapPolicy: { mode: 'from-sequence', sequence: 2n } });
    const cursor = await service.getCursor(namespace, bounded.definitionId, bounded.activationGeneration);
    if (cursor?.committedHighWaterMark !== 2n) throw new Error('from-sequence did not pin exact replay head');
    try { await service.activate({ namespace, descriptor: { ...descriptor, definitionId: 'synthetic.future' }, bootstrapPolicy: { mode: 'from-sequence', sequence: 4n } }); throw new Error('future sequence accepted'); } catch (error) { if (!(error instanceof Error) || !error.message.includes('AGENT_WORK_BOOTSTRAP_SEQUENCE_AHEAD_OF_HEAD')) throw error; }
  });

  await check('P9_48_I3 activation-generation/high-water CAS and head bound', async () => {
    const first = await service.getCursor(namespace, descriptor.definitionId, 1);
    if (!first) throw new Error('missing activation cursor');
    const advanced = await service.advanceCursor({ namespace, definitionId: descriptor.definitionId, activationGeneration: 1, expectedCommittedHighWaterMark: 3n, throughSequence: 3n });
    if (advanced.committedHighWaterMark !== 3n) throw new Error('same high-water CAS did not return cursor');
    try { await service.advanceCursor({ namespace, definitionId: descriptor.definitionId, activationGeneration: 1, expectedCommittedHighWaterMark: 2n, throughSequence: 3n }); throw new Error('stale CAS accepted'); } catch (error) { if (!(error instanceof AgentWorkActivationConflictError)) throw error; }
    try { await service.advanceCursor({ namespace, definitionId: descriptor.definitionId, activationGeneration: 1, expectedCommittedHighWaterMark: 3n, throughSequence: 4n }); throw new Error('ahead cursor accepted'); } catch (error) { if (!(error instanceof Error) || !error.message.includes('AGENT_WORK_CURSOR_AHEAD_OF_HEAD')) throw error; }
  });

  await check('P9_48_I4 disable modes persist explicit lifecycle intent without queue runtime', async () => {
    const paused = await service.disable({ namespace, definitionId: 'synthetic.bounded', activationGeneration: 1, mode: 'pause-preserve-queue' });
    if (paused.state !== 'paused' || paused.disableMode !== 'pause-preserve-queue') throw new Error('pause mode not durable');
    const drained = await service.disable({ namespace, definitionId: descriptor.definitionId, activationGeneration: 1, mode: 'stop-new-work-drain-active' });
    if (drained.state !== 'paused' || drained.disableMode !== 'stop-new-work-drain-active') throw new Error('drain mode not durable');
    const cancelled = await service.disable({ namespace, definitionId: descriptor.definitionId, activationGeneration: 1, mode: 'cancel-unclaimed-fail-active' });
    if (cancelled.state !== 'disabled' || cancelled.disableMode !== 'cancel-unclaimed-fail-active') throw new Error('cancel/fail mode not durable');
  });

  await check('P9_48_I5 exact release and descriptor mismatch fail closed', async () => {
    try { await service.activate({ namespace, descriptor: { ...descriptor, definitionId: 'synthetic.missing-release', moduleRelease: { ...release, sourceIntegrity: digest('missing') } }, bootstrapPolicy: { mode: 'from-current-head' } }); throw new Error('missing exact release accepted'); } catch (error) { if (!(error instanceof AgentWorkActivationUnavailableError)) throw error; }
    const raw = await storage.query('SELECT descriptor_digest, module_id, module_version, source_integrity FROM agent_work_definition_activations WHERE namespace = $1 AND definition_id = $2', [namespace, descriptor.definitionId]);
    if (raw[0]?.descriptor_digest !== descriptor.descriptorDigest || raw[0]?.source_integrity !== release.sourceIntegrity) throw new Error('activation did not retain exact provenance');
  });

  await check('P9_48_I6 rollback and scope absence', async () => {
    const before = await storage.query('SELECT count(*)::int AS count FROM agent_work_definition_activations WHERE namespace = $1', [namespace]);
    try { await storage.withTransaction(async (tx) => { await tx.execute(`INSERT INTO agent_work_definition_activations (namespace, definition_id, definition_version, descriptor_digest, module_id, module_version, source_integrity, release_availability, activation_generation, bootstrap_mode, state, activated_at, updated_at) VALUES ($1,'synthetic.rollback','1.0.0',$2,$3,$4,$5,'resident-until-drained',99,'from-current-head','active',$6,$6)`, [namespace, digest('rollback'), release.moduleId, release.moduleVersion, release.sourceIntegrity, now]); throw new Error('injected rollback'); }); } catch (error) { if (!(error instanceof Error) || error.message !== 'injected rollback') throw error; }
    const after = await storage.query('SELECT count(*)::int AS count FROM agent_work_definition_activations WHERE namespace = $1', [namespace]);
    if (Number(after[0]?.count) !== Number(before[0]?.count)) throw new Error('rolled-back activation survived');
    const source = await import('node:fs/promises');
    const migration = await source.readFile(new URL('../../src/core/storage/postgres/sql/051_agent_work_definition_activation.sql', import.meta.url), 'utf8');
    if (/modules\/sdlc|CREATE\s+TABLE[^;]+workflow_queue|dispatch/i.test(migration)) throw new Error('P9-48 migration contains deferred/module-private authority');
  });
} finally {
  if (storage) {
    await storage.execute('DELETE FROM agent_work_definition_cursors WHERE namespace = $1', [namespace]).catch(() => undefined);
    await storage.execute('DELETE FROM agent_work_definition_activations WHERE namespace = $1', [namespace]).catch(() => undefined);
    await storage.execute('DELETE FROM graph_change_journal WHERE namespace = $1', [namespace]).catch(() => undefined);
    await storage.execute('DELETE FROM graph_change_journal_heads WHERE namespace = $1', [namespace]).catch(() => undefined);
    await storage.execute('DELETE FROM installed_modules WHERE namespace = $1', [namespace]).catch(() => undefined);
    await storage.execute('DELETE FROM namespaces WHERE name = $1', [namespace]).catch(() => undefined);
    await storage.close();
  }
}
console.log(failures.length ? `NOT PROVEN P9-48: ${failures.join('; ')}` : 'PROVEN P9_48_I1 P9_48_I2 P9_48_I3 P9_48_I4 P9_48_I5 P9_48_I6');
if (strict && failures.length) process.exit(1);