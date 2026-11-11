#!/usr/bin/env node
/** Isolated competing claimant used only by the P6-06 real-PostgreSQL audit. */
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { PostgresWorkflowAttemptRepository } from '../../src/core/workflow/PostgresWorkflowAttemptRepository.ts';
import { auditDatabaseFromArgv } from '../auditConfiguration.js';

const [workerInstance, sourceIdempotencyKey, ...databaseArgs] = process.argv.slice(2);
const auditDatabase = auditDatabaseFromArgv(databaseArgs);
const config = { provider: 'postgresql', database: { host: auditDatabase.host, port: Number(auditDatabase.port), database: auditDatabase.database, user: auditDatabase.user, password: auditDatabase.password, ssl: auditDatabase.ssl }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'info', format: 'text' }, resolvedAt: new Date() };
const storage = new PostgresStorageProvider(config);
try { const result = await new PostgresWorkflowAttemptRepository(storage).claimNextLegacy({ workerInstance, sourceIdempotencyKey, leaseDurationMs: 60_000 }, async () => true); console.log(JSON.stringify({ claimed: result?.attempt.workerInstance ?? null })); } finally { await storage.close(); }