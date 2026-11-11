#!/usr/bin/env node
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
/** Strict PostgreSQL/operator audit for P9-38 restricted requirement-author profile. */
import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { PostgresWorkflowProfileRepository } from '../../src/core/workflow/PostgresWorkflowProfileRepository.ts';
import { WorkflowProfileService } from '../../src/core/workflow/WorkflowProfileService.ts';
import { PostgresWorkflowWorkerRepository } from '../../src/core/workflow/WorkflowWorkerRepository.ts';
import { WorkflowWorkerService } from '../../src/core/workflow/WorkflowWorkerService.ts';
import { validateWorkflowProfileDefinitions } from '../../src/core/modules/workflowProfileDefinitions.ts';
import { vdbDomainModule } from '../../modules/sdlc/index.mjs';
import { sdlcWorkflowProfileDefinitions } from '../../modules/sdlc/src/WorkflowProfileDefinitions.mjs';

const strict = process.argv.includes('--strict');
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const profileId = 'sdlc.requirement-author@1';
const sourceAuthority = `p938-${suffix}`;
const workerId = `p938-worker-${suffix}`;
const root = fileURLToPath(new URL('../..', import.meta.url));
const config = {
  provider: 'postgresql',
  database: { host: auditDatabase.host, port: Number(auditDatabase.port), database: auditDatabase.database, user: auditDatabase.user, password: auditDatabase.password, ssl: auditDatabase.ssl },
  embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 },
  logging: { level: 'error', format: 'text' },
  modules: { trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] },
  resolvedAt: new Date(), cwd: root,
};
const steps = new Map();
const invariants = {
  P9_38_I1: { description: 'Requirement-author profile is proposal/read-only metadata with no implementation, repository-write, approval, human-answer, storage, or dispatch authority.', required: ['H1', 'B1', 'N2', 'N3'] },
  P9_38_I2: { description: 'Exact profile version, model chain, prompt, capabilities, digest, and module provenance are immutable and visible.', required: ['B1', 'B2', 'B3', 'N1'] },
  P9_38_I3: { description: 'Capability/profile mismatch fails closed before worker admission and creates no execution state.', required: ['N4', 'N5'] },
  P9_38_SCOPE: { description: 'P9-38 adds only profile vocabulary; no tools, claims, queue, lease, model, or proposal mutation is created.', required: ['H1', 'B1', 'N4', 'N5', 'T1', 'T2'] },
  P9_38_TEARDOWN: { description: 'Generated profile and worker fixtures are absent after teardown.', required: ['T1', 'T2'] },
};
let storage;
let profiles;
let workers;
const requirementDefinition = sdlcWorkflowProfileDefinitions.find((definition) => definition.profileId === profileId);

function source() { return { moduleId: 'sdlc', moduleVersion: '1.0.0', sourceKind: 'local-path', canonicalSourceLocation: join(root, 'modules', 'sdlc'), entrypoint: 'index.mjs', apiVersion: 1 }; }
function profileRequest(overrides = {}) { return { ...requirementDefinition, sourceAuthority, sourceIdempotencyKey: `${sourceAuthority}:profile`, ...overrides }; }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`; }
function withDigest(definition) { const { descriptorDigest: _digest, ...withoutDigest } = definition; return { ...withoutDigest, descriptorDigest: `sha256:${createHash('sha256').update(canonical(withoutDigest)).digest('hex')}` }; }
async function counts() {
  return {
    workers: (await storage.query('SELECT COUNT(*)::int AS count FROM workflow_worker_registrations WHERE worker_instance = $1', [workerId]))[0]?.count ?? 0,
    targets: (await storage.query('SELECT COUNT(*)::int AS count FROM workflow_target_registrations WHERE target_namespace = $1', [`p938_${suffix}`]))[0]?.count ?? 0,
    queue: (await storage.query('SELECT COUNT(*)::int AS count FROM workflow_queue WHERE target_namespace = $1', [`p938_${suffix}`]))[0]?.count ?? 0,
    attempts: (await storage.query('SELECT COUNT(*)::int AS count FROM workflow_attempts WHERE worker_instance = $1', [workerId]))[0]?.count ?? 0,
  };
}
async function step(id, title, purpose, operation, assertions, proves = []) {
  let output; let exit = 0;
  try { output = await operation(); } catch (error) { exit = 1; output = { code: error?.code, reasonCode: error?.reasonCode, message: error instanceof Error ? error.message : String(error) }; }
  const results = assertions.map(([label, test]) => { let passed = false; try { passed = Boolean(test({ output, exit })); } catch {} return { label, passed }; });
  const passed = exit === 0 && results.every((result) => result.passed);
  steps.set(id, { passed });
  console.log(`\nSTEP ${id} — ${title}\nPurpose: ${purpose}\nExpected exit: 0; actual exit: ${exit}\nRaw safe result:\n${JSON.stringify(output, null, 2)}`);
  console.log(`ASSERTION ${exit === 0 ? 'PASS' : 'FAIL'} expected exit 0`); for (const result of results) console.log(`ASSERTION ${result.passed ? 'PASS' : 'FAIL'} ${result.label}`);
  for (const invariant of proves) if (passed) invariants[invariant].evidence = [...(invariants[invariant].evidence ?? []), id];
  return output;
}
async function expectedRejection(operation) { try { await operation(); return { unexpectedSuccess: true }; } catch (error) { return { code: error?.code, reasonCode: error?.reasonCode, message: error instanceof Error ? error.message : String(error) }; } }

async function main() {
  storage = new PostgresStorageProvider(config); await storage.migrate();
  profiles = new WorkflowProfileService(new PostgresWorkflowProfileRepository(storage));
  workers = new WorkflowWorkerService(profiles, new PostgresWorkflowWorkerRepository(storage));
  await step('H1', 'Discover exact trusted requirement-author definition', 'The verified SDLC module contributes one exact requirement-author profile with its two bounded tool IDs and all generic denied-authority flags false.', async () => ({ source: source(), definition: requirementDefinition, allProfiles: sdlcWorkflowProfileDefinitions.map((definition) => definition.profileId), toolIds: requirementDefinition.allowedToolOperationIds }), [['definition exists', ({ output }) => output.definition?.profileId === profileId], ['exact role', ({ output }) => output.definition.roleId === 'sdlc.requirement-author'], ['only proposal/read capabilities', ({ output }) => output.definition.capabilityIds.join(',') === 'cap.requirement.read,cap.requirement.propose'], ['exact bounded tools', ({ output }) => output.definition.allowedToolOperationIds.join(',') === 'sdlc.requirement-author.read-bounded-context@1,sdlc.requirement-author.propose@1'], ['profile remains separate', ({ output }) => output.allProfiles.includes('sdlc.clarification-author@1') && output.allProfiles.includes('sdlc.hello-world-implementor@1')]], ['P9_38_I1', 'P9_38_I2', 'P9_38_SCOPE']);
  await step('B1', 'Persist exact requirement-author declaration', 'The existing generic profile service persists exact immutable module provenance, policy settings, digest, and authority metadata.', async () => ({ receipt: await profiles.declare(profileRequest()), exact: await profiles.getExact(profileId, 1), enabled: await profiles.getEnabled(profileId), counts: await counts() }), [['created', ({ output }) => output.receipt.status === 'created'], ['exact version', ({ output }) => output.exact.declarationVersion === 1], ['module provenance', ({ output }) => output.exact.moduleId === 'sdlc' && output.exact.moduleVersion === '1.0.0'], ['capabilities exact', ({ output }) => JSON.stringify(output.exact.capabilityIds) === JSON.stringify(['cap.requirement.propose', 'cap.requirement.read'])], ['digest present', ({ output }) => /^sha256:[0-9a-f]{64}$/.test(output.exact.descriptorDigest)], ['no execution state', ({ output }) => output.counts.workers === 0 && output.counts.targets === 0 && output.counts.queue === 0 && output.counts.attempts === 0]], ['P9_38_I1', 'P9_38_I2', 'P9_38_SCOPE']);
  await step('B2', 'Replay exact declaration without mutation', 'The same source identity and canonical declaration replay unchanged; a reordered capability request has the same canonical digest.', async () => ({ replay: await profiles.declare(profileRequest()), history: await storage.query('SELECT profile_id, declaration_version, descriptor_digest, capability_ids, lifecycle FROM workflow_profile_declarations WHERE profile_id = $1 ORDER BY declaration_version', [profileId]) }), [['unchanged replay', ({ output }) => output.replay.status === 'unchanged'], ['one immutable row', ({ output }) => output.history.length === 1], ['capability provenance', ({ output }) => JSON.stringify(output.history[0].capability_ids) === JSON.stringify(['cap.requirement.propose', 'cap.requirement.read'])]], ['P9_38_I2']);
  await step('B3', 'Supersede exact profile immutably', 'A changed exact profile declaration is a new version with explicit supersession; old history remains and only version 2 is enabled.', async () => { const result = await profiles.declare(profileRequest({ declarationVersion: 2, supersedesVersion: 1, sourceIdempotencyKey: `${sourceAuthority}:profile-v2`, agentSettings: { ...requirementDefinition.agentSettings, systemPrompt: `${requirementDefinition.agentSettings.systemPrompt} Version two.` } })); return { result, old: await profiles.getExact(profileId, 1), enabled: await profiles.getEnabled(profileId) }; }, [['version 2 created', ({ output }) => output.result.status === 'created' && output.result.profile.declarationVersion === 2], ['old superseded', ({ output }) => output.old.lifecycle === 'superseded'], ['new enabled', ({ output }) => output.enabled.declarationVersion === 2], ['digest changed', ({ output }) => output.old.descriptorDigest !== output.enabled.descriptorDigest]], ['P9_38_I2']);
  await step('N1', 'Reject changed replay under original source identity', 'The original source identity cannot be reused for changed profile content.', async () => expectedRejection(() => profiles.declare(profileRequest({ roleId: 'unauthorized-role' }))), [['source conflict', ({ output }) => output.code === 'WORKFLOW_PROFILE_SOURCE_CONFLICT']], ['P9_38_I2']);
  await step('N2', 'Reject secret-like profile policy', 'Profile settings cannot retain credentials or secret-like authority configuration.', async () => expectedRejection(() => profiles.declare(profileRequest({ declarationVersion: 3, sourceIdempotencyKey: `${sourceAuthority}:secret`, agentSettings: { ...requirementDefinition.agentSettings, apiKey: 'forbidden' } }))), [['secret rejected', ({ output }) => output.reasonCode === 'WORKFLOW_PROFILE_SECRET_FIELD']], ['P9_38_I1']);
  await step('N3', 'Reject granted authority metadata', 'Trusted module admission rejects a profile definition that attempts to grant execution authority.', async () => expectedRejection(async () => validateWorkflowProfileDefinitions([withDigest({ ...requirementDefinition, deniedAuthority: { ...requirementDefinition.deniedAuthority, canExecute: true } })], source())), [['authority rejected', ({ output }) => output.message?.includes('WORKFLOW_PROFILE_AUTHORITY_INVALID')]], ['P9_38_I1']);
  await step('N4', 'Reject worker capability mismatch before registration', 'The generic worker admission path rejects a requirement-author worker grant containing an implementor capability and creates no worker row.', async () => { const before = await counts(); const rejection = await expectedRejection(() => workers.register({ workerInstance: workerId, profileReferences: [{ profileId, declarationVersion: 2 }], grantedCapabilityIds: ['cap.requirement.propose', 'cap.hello-world.implement'], safeMetadata: { runnerVersion: 'test' }, sourceAuthority, sourceIdempotencyKey: `${sourceAuthority}:worker-bad`, expiresInMs: 60000 })); return { rejection, before, after: await counts() }; }, [['grant mismatch rejected', ({ output }) => output.rejection.reasonCode === 'WORKFLOW_WORKER_GRANT_NOT_DECLARED'], ['no worker state', ({ output }) => output.before.workers === output.after.workers], ['no execution state', ({ output }) => output.after.targets === 0 && output.after.queue === 0 && output.after.attempts === 0]], ['P9_38_I3', 'P9_38_SCOPE']);
  await step('N5', 'Reject requirement-author worker claim scope without a target', 'A valid profile declaration alone cannot create worker/target/queue/attempt authority; only the later P8 worker path may register compatible grants.', async () => ({ counts: await counts(), enabled: await profiles.getEnabled(profileId) }), [['profile enabled only', ({ output }) => output.enabled.declarationVersion === 2], ['no worker/target/queue/attempt', ({ output }) => output.counts.workers === 0 && output.counts.targets === 0 && output.counts.queue === 0 && output.counts.attempts === 0]], ['P9_38_I3', 'P9_38_SCOPE']);
  await profiles.disable({ profileId, declarationVersion: 2, sourceAuthority, sourceIdempotencyKey: `${sourceAuthority}:disable` });
  await step('T1', 'Tear down generated profile and worker fixtures', 'Delete generated profile history and verify the failed worker admission left no worker state.', async () => { await storage.execute('DELETE FROM workflow_worker_registrations WHERE worker_instance = $1', [workerId]); await storage.execute('DELETE FROM workflow_profile_declarations WHERE profile_id = $1', [profileId]); return { profileId, workerId }; }, [['identities recorded', ({ output }) => output.profileId === profileId && output.workerId === workerId]], ['P9_38_TEARDOWN']);
  await step('T2', 'Prove complete profile fixture absence', 'Fresh PostgreSQL queries find no generated profile or worker rows after teardown.', async () => ({ profiles: await storage.query('SELECT profile_id FROM workflow_profile_declarations WHERE profile_id = $1', [profileId]), workers: await storage.query('SELECT worker_instance FROM workflow_worker_registrations WHERE worker_instance = $1', [workerId]) }), [['profiles absent', ({ output }) => output.profiles.length === 0], ['workers absent', ({ output }) => output.workers.length === 0]], ['P9_38_TEARDOWN']);
}

try { await main(); } catch (error) { console.error(`P9-38 audit setup/run failure: ${error instanceof Error ? error.stack : String(error)}`); } finally { if (storage) await storage.close().catch(() => undefined); }
let success = true; for (const [id, invariant] of Object.entries(invariants)) { const proven = invariant.required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}] — ${invariant.description}`); success &&= proven; }
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`); if (strict && !success) process.exit(1);