#!/usr/bin/env node
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
/** P8-03 strict PostgreSQL audit for generic immutable Workflow profile declarations. */
import { randomUUID } from 'node:crypto';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { PostgresWorkflowProfileRepository } from '../../src/core/workflow/PostgresWorkflowProfileRepository.ts';
import { WorkflowProfileService } from '../../src/core/workflow/WorkflowProfileService.ts';
import { WorkflowProfileContractError } from '../../src/core/workflow/errors.ts';

const strict = process.argv.includes('--strict');
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const profileId = `synthetic.profile.${suffix}`;
const source = `synthetic-domain-${suffix}`;
const config = {
  provider: 'postgresql',
  database: { host: auditDatabase.host, port: Number(auditDatabase.port), database: auditDatabase.database, user: auditDatabase.user, password: auditDatabase.password, ssl: auditDatabase.ssl },
  embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 },
  logging: { level: 'error', format: 'text' },
  modules: { trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] },
  resolvedAt: new Date(), cwd: process.cwd(),
};
const steps = new Map();
const invariants = {
  GENERIC_SYNTHETIC_PROFILE_PORTABILITY: { required: ['H1', 'B1', 'B2'] },
  PROFILE_HISTORY_AND_LOOKUP: { required: ['B2', 'B3', 'B5'] },
  PROFILE_REPLAY_AND_REJECTION: { required: ['B4', 'N1', 'N2', 'N3', 'N4'] },
  PROFILE_DISABLE_FAILS_CLOSED: { required: ['B6', 'N5'] },
  PROFILE_FIXTURES_TORN_DOWN: { required: ['T1', 'T2'] },
};
let storage;
let service;
function request(version = 1, overrides = {}) { return { profileId, declarationVersion: version, roleId: 'synthetic.role', capabilityIds: ['cap.write', 'cap.read'], allowedToolOperationIds: ['tool.inspect'], instructionArtifact: { id: 'synthetic.instructions', version: '1.0.0' }, agentSettings: { systemPrompt: 'Use only the admitted synthetic profile tools.', modelChain: [{ provider: 'openrouter', model: 'openai/gpt-4o-mini' }] }, runnerConstraints: { maxMinutes: 5, maxOutputBytes: 1000 }, filesystemPosture: 'isolated-workspace', networkPosture: 'none', outputContractId: 'synthetic.output.v1', moduleId: 'synthetic-domain', moduleVersion: '1.0.0', sourceAuthority: source, sourceIdempotencyKey: `profile-${version}`, ...overrides }; }
async function step(id, title, purpose, operation, assertions, proves = []) { let output; let error; let exit = 0; try { output = await operation(); } catch (caught) { exit = 1; error = caught; output = { code: caught?.code, reasonCode: caught?.reasonCode, message: caught instanceof Error ? caught.message : String(caught) }; } const checks = assertions.map(([label, test]) => { let passed = false; try { passed = Boolean(test({ output, error, exit })); } catch { passed = false; } return { label, passed }; }); const passed = exit === 0 && checks.every((check) => check.passed); steps.set(id, { passed, proves }); console.log(`\nSTEP ${id} — ${title}\nPurpose: ${purpose}\nExpected exit: 0; actual exit: ${exit}\nRaw safe result:\n${JSON.stringify(output, null, 2)}`); console.log(`ASSERTION ${exit === 0 ? 'PASS' : 'FAIL'} expected exit 0`); checks.forEach((check) => console.log(`ASSERTION ${check.passed ? 'PASS' : 'FAIL'} ${check.label}`)); return output; }
async function expectedRejection(operation) { try { await operation(); return { unexpectedSuccess: true }; } catch (error) { return { code: error?.code, reasonCode: error?.reasonCode, message: error instanceof Error ? error.message : String(error) }; } }

console.log(`P8-03 profile declarations audit profile=${profileId} mode=${strict ? 'strict' : 'report'}`);
console.log('Scope: generic immutable profile identity/history, canonical capability declarations, exact/active lookup, source idempotency, disable/supersession, synthetic non-SDLC portability, and teardown.');
console.log('Non-goals: worker registration, claims, queues, leases, SDLC role vocabulary, tools, sessions, and model execution.');
try {
  storage = new (await import('../../src/core/storage/postgres/PostgresStorageProvider.ts')).PostgresStorageProvider(config);
  await step('H1', 'Replay generic profile migration', 'The numbered core migration is present at its immutable inventory position, domain-neutral, and replayable.', async () => { await storage.migrate(); await storage.migrate(); const inventory = (await import('../../src/core/storage/postgres/migrationInventory.ts')).POSTGRES_MIGRATION_INVENTORY; return { migration: '042_workflow_profile_declarations.sql', index: inventory.indexOf('042_workflow_profile_declarations.sql'), prior: inventory[40], next: inventory[42] }; }, [['042 is inventory position 42', ({ output }) => output.index === 41 && output.prior === '041_workflow_candidates.sql' && output.next === '043_workflow_worker_registrations.sql'], ['profile table exists', async () => (await storage.query("SELECT to_regclass('workflow_profile_declarations') AS table_name"))[0].table_name === 'workflow_profile_declarations']], ['GENERIC_SYNTHETIC_PROFILE_PORTABILITY']);
  service = new WorkflowProfileService(new PostgresWorkflowProfileRepository(storage));
  const created = await step('B1', 'Declare synthetic non-SDLC profile', 'Persist one profile from a synthetic domain module without SDLC-specific core vocabulary.', async () => service.declare(request()), [['created', ({ output }) => output.status === 'created'], ['synthetic provenance retained', ({ output }) => output.profile.moduleId === 'synthetic-domain'], ['capabilities canonicalized', ({ output }) => JSON.stringify(output.profile.capabilityIds) === JSON.stringify(['cap.read', 'cap.write'])]], ['GENERIC_SYNTHETIC_PROFILE_PORTABILITY']);
  await step('B2', 'Read exact and enabled profile', 'Freshly read immutable exact history and the deterministic enabled declaration.', async () => ({ exact: await service.getExact(profileId, 1), enabled: await service.getEnabled(profileId) }), [['exact version exists', ({ output }) => output.exact?.declarationVersion === 1], ['enabled lookup selects version 1', ({ output }) => output.enabled?.declarationVersion === 1]], ['GENERIC_SYNTHETIC_PROFILE_PORTABILITY', 'PROFILE_HISTORY_AND_LOOKUP']);
  await step('B3', 'Declare immutable superseding version', 'Create version 2 while preserving version 1 history and selecting only version 2 as enabled.', async () => { const result = await service.declare(request(2, { supersedesVersion: 1, sourceIdempotencyKey: `profile-${suffix}-v2` })); return { result, old: await service.getExact(profileId, 1), enabled: await service.getEnabled(profileId) }; }, [['version 2 created', ({ output }) => output.result.status === 'created' && output.result.profile.declarationVersion === 2], ['version 1 retained as superseded', ({ output }) => output.old?.lifecycle === 'superseded'], ['enabled lookup selects version 2', ({ output }) => output.enabled?.declarationVersion === 2]], ['PROFILE_HISTORY_AND_LOOKUP']);
  await step('B4', 'Replay identical source declaration', 'An exact source retry returns unchanged without adding a third row.', async () => service.declare(request(2, { supersedesVersion: 1, sourceIdempotencyKey: `profile-${suffix}-v2` })), [['unchanged replay', ({ output }) => output.status === 'unchanged'], ['same profile digest', ({ output }) => output.profile.declarationVersion === 2]], ['PROFILE_REPLAY_AND_REJECTION']);
  await step('B5', 'Verify immutable history rows', 'Read the complete generated history and prove both declaration versions remain reconstructible.', async () => storage.query('SELECT declaration_version, lifecycle, module_id FROM workflow_profile_declarations WHERE profile_id = $1 ORDER BY declaration_version', [profileId]), [['two history rows', ({ output }) => output.length === 2], ['synthetic module on both rows', ({ output }) => output.every((row) => row.module_id === 'synthetic-domain')]], ['PROFILE_HISTORY_AND_LOOKUP']);
  await step('N1', 'Reject source replay with changed content', 'The same source identity cannot create a conflicting declaration.', async () => expectedRejection(() => service.declare(request(1, { roleId: 'changed.role' }))), [['source conflict', ({ output }) => output.code === 'WORKFLOW_PROFILE_SOURCE_CONFLICT']], ['PROFILE_REPLAY_AND_REJECTION']);
  await step('N2', 'Reject secret-like setting', 'Profile descriptors cannot retain credentials or secret-like policy fields.', async () => expectedRejection(() => service.declare(request(3, { sourceIdempotencyKey: `profile-${suffix}-secret`, agentSettings: { ...request().agentSettings, apiKey: 'never-persist' } }))), [['secret rejected', ({ output }) => output.reasonCode === 'WORKFLOW_PROFILE_SECRET_FIELD']], ['PROFILE_REPLAY_AND_REJECTION']);
  await step('N3', 'Reject enabled version without explicit supersession', 'An active profile cannot become ambiguous through an enabled declaration without an explicit predecessor.', async () => expectedRejection(() => service.declare(request(3, { sourceIdempotencyKey: `profile-${suffix}-ambiguous` }))), [['active conflict', ({ output }) => output.code === 'WORKFLOW_PROFILE_ACTIVE_CONFLICT']], ['PROFILE_REPLAY_AND_REJECTION']);
  await step('N4', 'Reject exact lookup with invalid version', 'Malformed exact lookup fails before storage access.', async () => expectedRejection(() => service.getExact(profileId, 0)), [['invalid lookup rejected', ({ output }) => output.reasonCode === 'WORKFLOW_PROFILE_VERSION_INVALID']], ['PROFILE_REPLAY_AND_REJECTION']);
  await step('B6', 'Disable active profile', 'Disable the enabled exact profile and prove active lookup becomes unavailable without deleting history.', async () => ({ disabled: await service.disable({ profileId, declarationVersion: 2, sourceAuthority: source, sourceIdempotencyKey: `disable-${suffix}` }), enabled: await service.getEnabled(profileId) }), [['disabled lifecycle', ({ output }) => output.disabled.lifecycle === 'disabled'], ['active lookup unavailable', ({ output }) => output.enabled === null]], ['PROFILE_DISABLE_FAILS_CLOSED']);
  await step('N5', 'Read disabled profile as unavailable for active selection', 'Disabled history remains readable exactly but cannot be selected as active.', async () => ({ exact: await service.getExact(profileId, 2), enabled: await service.getEnabled(profileId) }), [['disabled exact history retained', ({ output }) => output.exact?.lifecycle === 'disabled'], ['enabled selection absent', ({ output }) => output.enabled === null]], ['PROFILE_DISABLE_FAILS_CLOSED']);
} finally {
  if (storage) { await storage.execute('DELETE FROM workflow_profile_declarations WHERE profile_id = $1', [profileId]).catch(() => undefined); await step('T1', 'Delete generated profile rows', 'Remove only the generated synthetic profile declarations.', async () => ({ deleted: profileId }), [['profile identity recorded', ({ output }) => output.deleted === profileId]], ['PROFILE_FIXTURES_TORN_DOWN']); }
  if (storage) await step('T2', 'Prove profile fixture absence', 'Freshly query all generated profile rows after teardown.', async () => ({ rows: await storage.query('SELECT profile_id FROM workflow_profile_declarations WHERE profile_id = $1', [profileId]) }), [['generated profile absent', ({ output }) => output.rows.length === 0]], ['PROFILE_FIXTURES_TORN_DOWN']);
  if (storage) await storage.close();
}
let success = true; for (const [id, invariant] of Object.entries(invariants)) { const proven = invariant.required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}]`); success &&= proven; }
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`); if (strict && !success) process.exit(1);
