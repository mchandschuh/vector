#!/usr/bin/env node

import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { createContext } from '../../src/core/cli/ContextFactory.ts';
import { InMemoryModuleRegistry } from '../../src/core/modules/moduleRegistry.ts';
import { NodeModuleSourceVerifier } from '../../src/core/modules/NodeModuleSourceVerifier.ts';
import { vdbDomainModule } from '../../modules/sdlc/index.mjs';
import { sdlcWorkflowProfileDefinitions } from '../../modules/sdlc/src/WorkflowProfileDefinitions.mjs';

const strict = process.argv.includes('--strict');
const database = auditDatabaseFromArgv(process.argv);
const root = process.cwd();
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const namespace = `b0053_c13_${suffix}`;
const serverPort = 18100 + (Number.parseInt(suffix.slice(0, 4), 16) % 700);
const endpoint = `http://127.0.0.1:${serverPort}`;
const workerInstance = `${namespace}:worker`;
const sourceAuthority = `${namespace}:audit`;
const profile = sdlcWorkflowProfileDefinitions.find((value) => value.profileId === 'sdlc.independent-reviewer@1');
if (!profile) throw new Error('B0053_RECOVERY_PROFILE_MISSING');
const capabilities = ['cap.review.read', 'cap.review.recommend'];
const children = new Set();
let storage;
let built;
const steps = new Map();

function safe(value) {
  if (value instanceof Error) return { code: value.code, message: value.message.replace(/(?:password|secret|token|api[_-]?key|authorization)\s*[:=]\s*\S+/gi, '[REDACTED]') };
  return value;
}

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

function http(method, path, body) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = request({ hostname: '127.0.0.1', port: serverPort, method, path, headers: payload ? { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(payload)) } : {} }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      res.on('end', () => { let parsed; try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { parsed = { raw: Buffer.concat(chunks).toString('utf8') }; } resolve({ status: res.statusCode ?? 0, body: parsed }); });
    });
    req.once('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function start(command, args, env) {
  const child = spawn(process.execPath, args, { cwd: root, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.receipt = { stdout: '', stderr: '' };
  child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
  child.stdout.on('data', (value) => { child.receipt.stdout += value; });
  child.stderr.on('data', (value) => { child.receipt.stderr += value; });
  children.add(child); child.once('exit', () => children.delete(child));
  return child;
}

function stop(child, signal = 'SIGTERM') {
  return new Promise((resolve) => {
    if (!child || child.exitCode !== null) return resolve({ code: child?.exitCode ?? null, signal: null });
    const timer = setTimeout(() => child.kill('SIGKILL'), 5_000);
    child.once('exit', (code, exitedSignal) => { clearTimeout(timer); resolve({ code, signal: exitedSignal }); });
    child.kill(signal);
  });
}

async function waitFor(predicate, timeoutMs = 20_000, label = 'condition') {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const value = await predicate();
      if (value) return value;
    } catch {
      // Fresh child processes can refuse connections during bounded startup.
    }
    await sleep(100);
  }
  throw new Error(`B0053_RECOVERY_TIMEOUT:${label}`);
}

async function step(id, title, operation, check) {
  let output; let error;
  try { output = await operation(); } catch (caught) { error = caught; output = safe(caught); }
  const passed = !error && check(output);
  steps.set(id, passed);
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id}: ${title} ${JSON.stringify(safe(output))}`);
  if (error) console.log(`  error=${JSON.stringify(safe(error))}`);
  return output;
}

async function exact(record) {
  return { namespace, logicalId: record.logicalId, recordId: record.recordId, version: record.version };
}

async function createRecord(logicalType, logicalId, payload, title = logicalId) {
  return built.context.records.create({ namespace, logicalType, recordKind: 'internal', logicalId, title, payload });
}

async function writeInterruptedRuntimeModule(path) {
  const processModule = pathToFileURL(join(root, 'dist/runner/AgentWorkerProcess.js')).href;
  const clientModule = pathToFileURL(join(root, 'dist/runner/WorkerControlClient.js')).href;
  const contents = `import { AgentWorkerProcess } from ${JSON.stringify(processModule)};\nimport { WorkerControlClient } from ${JSON.stringify(clientModule)};\nexport async function createAgentWorkerProcess() {\n  const endpoint = process.env.VECTOR_SERVER_ENDPOINT;\n  const profileId = process.env.VECTOR_AGENT_PROFILE_ID;\n  const declarationVersion = Number(process.env.VECTOR_AGENT_PROFILE_VERSION ?? '1');\n  const capabilities = (process.env.VECTOR_AGENT_CAPABILITIES ?? '').split(',').map((value) => value.trim()).filter(Boolean);\n  const protocol = new WorkerControlClient(endpoint);\n  const sdk = { create: async () => ({ sessionId: 'interrupted-session', start: async () => new Promise(() => {}), stop: async () => {}, dispose: async () => {}, abort: async () => {} }) };\n  return new AgentWorkerProcess({ protocol, sdk, workerInstance: process.env.VECTOR_AGENT_WORKER_INSTANCE, registrationGeneration: Number(process.env.VECTOR_AGENT_WORKER_GENERATION ?? '1'), registerRequest: { profileReferences: [{ profileId, declarationVersion }], grantedCapabilityIds: capabilities, sourceAuthority: process.env.VECTOR_AGENT_SOURCE_AUTHORITY, sourceIdempotencyKey: process.env.VECTOR_AGENT_REGISTRATION_KEY, expiresInMs: Number(process.env.VECTOR_AGENT_REGISTRATION_TTL_MS ?? '10000') }, resolveRuntime: async (manifest) => ({ profileId: manifest.profileId, declarationVersion: manifest.profileDeclarationVersion, roleId: manifest.profileId, agentSettings: { systemPrompt: 'Hold this bounded attempt until the audit terminates the worker.', modelChain: [{ provider: 'audit', model: 'audit' }] } }) });\n}`;
  await writeFile(path, contents, { mode: 0o600 });
}

async function cleanupWorkflow() {
  if (!storage) return;
  const attemptScoped = ['workflow_context_bundles', 'workflow_candidates', 'workflow_attempt_operations', 'workflow_leases'];
  for (const table of attemptScoped) await storage.execute(`DELETE FROM ${table} WHERE attempt_id IN (SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1)`, [namespace]).catch(() => undefined);
  await storage.execute('DELETE FROM workflow_attempts WHERE target_namespace = $1', [namespace]).catch(() => undefined);
  for (const table of ['workflow_queue', 'workflow_readiness_projections', 'workflow_target_registrations']) await storage.execute(`DELETE FROM ${table} WHERE target_namespace = $1`, [namespace]).catch(() => undefined);
  await storage.execute('DELETE FROM workflow_worker_registrations WHERE worker_instance = $1', [workerInstance]).catch(() => undefined);
  await storage.execute('DELETE FROM workflow_profile_declarations WHERE source_authority LIKE $1', [`${sourceAuthority}%`]).catch(() => undefined);
  await built?.context.namespaces.delete(namespace, true).catch(() => undefined);
}

console.log(`B0053-C13 worker/provider recovery audit namespace=${namespace} mode=${strict ? 'strict' : 'report'}`);
console.log('Scope: exact persisted execution profile/requirement, real HTTP worker process interruption, expired-lease recovery, provider-backed completion/failure, no-duplicate readback, registration replacement, and teardown.');
console.log('Boundary: the first interrupted worker uses an injected hold-only SDK to make crash timing deterministic; it does not claim provider success.');

try {
  const config = {
    provider: 'postgresql',
    database: { host: database.host, port: Number(database.port), database: database.database, user: database.user, password: database.password, ssl: database.ssl },
    embedding: { provider: 'openrouter', model: 'openai/text-embedding-3-small', apiKey: process.env.OPENROUTER_API_KEY ?? '', dimensions: 1536 },
    logging: { level: 'error', format: 'text' },
    modules: { trustedLocalRoots: [join(root, 'modules')], allowPackageResolution: false, requiredIntegrity: false, installCandidates: [] },
    resolvedAt: new Date(), cwd: root,
  };
  const verifier = new NodeModuleSourceVerifier({ resolutionBase: root });
  const source = await verifier.verify({ moduleId: 'sdlc', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: 'modules/sdlc', entrypoint: 'index.mjs' }, config.modules);
  const moduleRegistry = new InMemoryModuleRegistry(); moduleRegistry.register({ module: vdbDomainModule, source });
  storage = new PostgresStorageProvider(config);
  built = createContext({ config, namespace, moduleRegistry, dryRun: false, jsonMode: true });
  await built.context.storage.migrate();
  await built.context.namespaces.create(namespace, 'B0053 C13 worker/provider recovery fixture');
  await built.context.moduleInstallations.install({ moduleId: 'sdlc', namespace, expectedVersion: '1.0.0' });

  const profiles = new (await import('../../src/core/workflow/WorkflowProfileService.ts')).WorkflowProfileService(new (await import('../../src/core/workflow/PostgresWorkflowProfileRepository.ts')).PostgresWorkflowProfileRepository(storage));
  await profiles.declare({ ...profile, sourceAuthority: `${sourceAuthority}:profile`, sourceIdempotencyKey: `${sourceAuthority}:profile` });
  const repository = await createRecord('repository', `${namespace}:repository`, { canonicalUrl: 'https://example.invalid/b0053.git', objectFormat: 'sha1', defaultBranch: 'main' });
  const repositoryRef = await exact(repository);
  const readinessFacts = { state: 'ready', current: true, authorized: true, owner: { kind: 'human', id: 'audit-owner' }, scope: { repository: repositoryRef, branch: 'main' } };
  const requirement = await createRecord('requirement', `${namespace}:requirement`, { kind: 'functional', status: 'approved', acceptanceCriteria: [{ id: 'AC-1', statement: 'The bounded recovery attempt completes or records provider failure.' }], readiness: readinessFacts });
  const testCase = await createRecord('test-case', `${namespace}:test-case`, { kind: 'acceptance', status: 'active', steps: [{ id: 'STEP-RECOVERY', action: 'Read back the replacement attempt state.', expected: 'Exactly one replacement completion is durable.' }], readiness: readinessFacts });
  const snapshot = await createRecord('code-snapshot', `${namespace}:snapshot`, { formatVersion: 1, capturedAt: new Date().toISOString(), repository: { system: 'b0053-audit', externalId: namespace }, canonicalDigest: { algorithm: 'sha256', value: 'c'.repeat(64) }, completeness: 'complete', components: [{ kind: 'head', digest: { algorithm: 'sha256', value: 'c'.repeat(64) }, availability: 'available' }] });
  const snapshotRef = await exact(snapshot);
  const policy = await createRecord('execution-policy-profile', `${namespace}:policy`, { policyId: `${namespace}:policy`, selectionRule: 'B0053 C13 recovery fixture', minimumConfidence: 0, budgets: { maxMinutes: 5, maxTokens: 1000 }, approvalMode: 'auto-eligible', requiredArtifacts: ['design-brief', 'execution-package'], evaluator: { id: `${namespace}:evaluator`, version: '1' }, eligibility: { allowAutoDispatch: true, gates: [{ id: 'requirements', logicalType: 'requirement' }, { id: 'architecture', logicalType: 'design-brief' }, { id: 'testStrategy', logicalType: 'test-case' }], childQuestions: { requireAllAnswered: false } } });
  const policyRef = await exact(policy);
  const testRef = await exact(testCase);
  const design = await createRecord('design-brief', `${namespace}:design`, { plannedCommit: { namespace, logicalId: `${namespace}:planned-commit`, recordId: `${namespace}:planned-commit-v1`, version: 1 }, repository: repositoryRef, baseSnapshot: snapshotRef, findings: [{ id: 'FIND-RECOVERY', summary: 'The worker replacement must reclaim an expired lease.' }], validationPlan: [testRef], readiness: readinessFacts });
  const executionRequirement = { requirementVersion: '1.0.0', requirementDigest: `sha256:${'b'.repeat(64)}`, profileId: profile.profileId, profileDeclarationVersion: profile.declarationVersion, requiredCapabilityIds: capabilities };
  const workPayload = { kind: 'task', status: 'open', extensions: { 'sdlc.eligible-scoped-work': { owner: { kind: 'human', id: 'audit-owner' }, scope: { repository: repositoryRef, branch: 'main' }, gates: [{ id: 'requirements', refs: [await exact(requirement)] }, { id: 'architecture', refs: [await exact(design)] }, { id: 'testStrategy', refs: [testRef] }], policy: policyRef, executionRequirement } } };
  const work = await createRecord('work-item', `${namespace}:work-main`, workPayload);
  const workRef = await exact(work);
  const target = await built.context.workflowTargets.register({ providerId: 'sdlc.eligible-scoped-work', target: workRef, sourceIdempotencyKey: `${sourceAuthority}:target-main` });
  const readiness = await built.context.workflowReconciliation.reconcileBatch({ maxTargets: 1, batchKey: `${sourceAuthority}:reconcile-main`, targetRefs: [workRef] });

  await step('H1', 'Persist complete exact execution fixture', async () => ({ profileId: profile.profileId, profileVersion: profile.declarationVersion, target: target.registration.target, executionRequirement: Boolean(target.registration.executionRequirement), readiness: readiness.items[0]?.status }), (value) => value.executionRequirement && value.readiness === 'queued');

  const runtimeModule = join('/tmp', `${namespace}-interrupted-worker.mjs`);
  await writeInterruptedRuntimeModule(runtimeModule);
  const commonWorkerEnv = { VECTOR_SERVER_ENDPOINT: endpoint, VECTOR_AGENT_PROFILE_ID: profile.profileId, VECTOR_AGENT_PROFILE_VERSION: '1', VECTOR_AGENT_CAPABILITIES: capabilities.join(','), VECTOR_AGENT_WORKER_INSTANCE: workerInstance, VECTOR_AGENT_SOURCE_AUTHORITY: sourceAuthority, VECTOR_AGENT_REGISTRATION_TTL_MS: '10000' };
  const server = start('server', [`${root}/dist/server/main.js`], { VDB_DB_HOST: database.host, VDB_DB_PORT: String(database.port), VDB_DB_NAME: database.database, VDB_DB_USER: database.user, VDB_DB_PASSWORD: database.password, VDB_DB_SSL: String(database.ssl), VDB_EMBEDDING_PROVIDER: 'openrouter', VDB_EMBEDDING_MODEL: 'openai/text-embedding-3-small', VDB_EMBEDDING_API_KEY: process.env.OPENROUTER_API_KEY ?? '', VDB_EMBEDDING_DIMENSIONS: '1536', VDB_MODULE_TRUSTED_LOCAL_ROOTS: join(root, 'modules'), VDB_MODULE_ALLOW_PACKAGE_RESOLUTION: 'false', VDB_MODULE_REQUIRED_INTEGRITY: 'true', VDB_HTTP_HOST: '127.0.0.1', VDB_HTTP_PORT: String(serverPort), VDB_AGENT_WORK_SUPERVISOR_ENABLED: 'false', VDB_EMBEDDING_SUPERVISOR_ENABLED: 'false' });
  try {
    await waitFor(async () => (await http('GET', '/healthz')).status === 200, 20_000, 'server');
  } catch (error) {
    console.log(`server-startup-receipt=${JSON.stringify(safe(server.receipt))}`);
    throw error;
  }

  const interrupted = start('worker-interrupted', [`${root}/bin/vector-agent-worker.js`], { ...commonWorkerEnv, VECTOR_AGENT_WORKER_GENERATION: '1', VECTOR_AGENT_REGISTRATION_KEY: `${sourceAuthority}:worker:g1`, VECTOR_AGENT_WORKER_RUNTIME_MODULE: pathToFileURL(runtimeModule).href });
  const attempt = await waitFor(async () => { const rows = await storage.query('SELECT attempt_id, state FROM workflow_attempts WHERE target_namespace = $1 ORDER BY claimed_at DESC LIMIT 1', [namespace]); return rows[0]?.state === 'leased' ? rows[0] : null; }, 20_000, 'first leased attempt');
  const interruptedStop = await stop(interrupted, 'SIGKILL');
  await storage.execute("UPDATE workflow_leases SET expires_at = NOW() - INTERVAL '1 second' WHERE attempt_id = $1", [attempt.attempt_id]);
  await step('B1', 'Terminate first worker after a real HTTP claim', async () => ({ process: interruptedStop, attemptId: attempt.attempt_id, state: (await storage.query('SELECT state FROM workflow_attempts WHERE attempt_id = $1', [attempt.attempt_id]))[0]?.state }), (value) => value.process.signal === 'SIGKILL' && value.state === 'leased');

  const registration = await http('POST', '/v1/worker/register', { workerInstance, registrationGeneration: 2, profileReferences: [{ profileId: profile.profileId, declarationVersion: profile.declarationVersion }], grantedCapabilityIds: capabilities, safeMetadata: { runnerVersion: 'vector-agent-worker' }, sourceAuthority, sourceIdempotencyKey: `${sourceAuthority}:worker:g2`, expiresInMs: 60_000, replaceActive: true });
  const replacement = start('worker-replacement', [`${root}/bin/vector-agent-worker.js`], { ...commonWorkerEnv, VECTOR_AGENT_WORKER_GENERATION: '2', VECTOR_AGENT_REGISTRATION_KEY: `${sourceAuthority}:worker:g2`, VECTOR_AGENT_PROVIDER: 'openrouter', VECTOR_AGENT_MODEL: 'openai/gpt-5.6-luna', VECTOR_AGENT_SYSTEM_PROMPT: 'Return only one short final response: bounded attempt completed.', VECTOR_AGENT_API_KEY: process.env.OPENROUTER_API_KEY ?? '' });
  let recovered;
  try {
    recovered = await waitFor(async () => { const rows = await storage.query('SELECT a.attempt_id, a.state, a.worker_instance, a.registration_generation, l.active FROM workflow_attempts a JOIN workflow_leases l ON l.attempt_id = a.attempt_id WHERE a.target_namespace = $1 ORDER BY a.claimed_at DESC', [namespace]); return rows.find((row) => row.attempt_id === attempt.attempt_id && row.state === 'expired') && rows.find((row) => row.attempt_id !== attempt.attempt_id && row.state === 'completed') ? rows : null; }, 60_000, 'replacement completion');
  } catch (error) {
    console.log(`server-receipt=${JSON.stringify(safe(server.receipt))}`);
    console.log(`replacement-receipt=${JSON.stringify(safe(replacement.receipt))}`);
    console.log(`replacement-registration=${JSON.stringify(await storage.query('SELECT lifecycle, registration_generation, expires_at FROM workflow_worker_registrations WHERE worker_instance = $1 ORDER BY registration_generation', [workerInstance]))}`);
    console.log(`replacement-attempts=${JSON.stringify(await storage.query('SELECT a.attempt_id, a.state, a.registration_generation, l.active, l.expires_at FROM workflow_attempts a JOIN workflow_leases l ON l.attempt_id = a.attempt_id WHERE a.target_namespace = $1 ORDER BY a.claimed_at', [namespace]))}`);
    throw error;
  }
  await step('B2', 'Recover the expired lease with a replacement worker and real provider completion', async () => ({ registrationStatus: registration.status, attempts: recovered.map(({ attempt_id, state, worker_instance, registration_generation, active }) => ({ attempt_id, state, worker_instance, registration_generation, active })) }), (value) => value.registrationStatus === 200 && value.attempts.some((row) => row.attempt_id === attempt.attempt_id && row.state === 'expired') && value.attempts.some((row) => row.state === 'completed' && row.registration_generation === 2));
  const countAfterCompletion = (await storage.query('SELECT count(*)::int AS count FROM workflow_attempts WHERE target_namespace = $1', [namespace]))[0].count;
  await sleep(1_000);
  await step('B3', 'Prove no duplicate completion after replacement recovery', async () => ({ attemptCount: countAfterCompletion, currentAttemptCount: (await storage.query('SELECT count(*)::int AS count FROM workflow_attempts WHERE target_namespace = $1', [namespace]))[0].count, activeQueue: (await storage.query('SELECT count(*)::int AS count FROM workflow_queue WHERE target_namespace = $1 AND active', [namespace]))[0].count }), (value) => value.attemptCount === 2 && value.currentAttemptCount === 2 && value.activeQueue === 0);

  await stop(replacement);
  const failureWorkUpdate = await built.context.records.update(work.logicalId, { expectedVersion: 1, payload: workPayload, changeReason: 'B0053 C13 provider failure target version' }, namespace);
  const failureWorkRef = await exact(failureWorkUpdate);
  const failureTarget = await built.context.workflowTargets.register({ providerId: 'sdlc.eligible-scoped-work', target: failureWorkRef, sourceIdempotencyKey: `${sourceAuthority}:target-failure` });
  const failureReadiness = await built.context.workflowReconciliation.reconcileBatch({ maxTargets: 1, batchKey: `${sourceAuthority}:reconcile-failure`, targetRefs: [failureWorkRef] });
  const failure = start('worker-provider-failure', [`${root}/bin/vector-agent-worker.js`], { ...commonWorkerEnv, VECTOR_AGENT_WORKER_GENERATION: '3', VECTOR_AGENT_REGISTRATION_KEY: `${sourceAuthority}:worker:g3`, VECTOR_AGENT_PROVIDER: 'openrouter', VECTOR_AGENT_MODEL: 'openai/model-that-does-not-exist-for-b0053', VECTOR_AGENT_SYSTEM_PROMPT: 'Return only one short final response: failure probe.' });
  const failedAttempt = await waitFor(async () => { const rows = await storage.query('SELECT a.attempt_id, a.state, a.registration_generation FROM workflow_attempts a WHERE a.target_namespace = $1 ORDER BY a.claimed_at DESC', [namespace]); return rows.find((row) => row.registration_generation === 3 && row.state === 'failed') ?? null; }, 60_000, 'provider terminal failure');
  await step('B4', 'Persist a provider-backed terminal failure without requeue', async () => ({ failureTarget: failureTarget.registration.target.version, readiness: failureReadiness.items[0]?.status, failedAttempt }), (value) => value.failureTarget === 2 && value.readiness === 'queued' && value.failedAttempt?.state === 'failed' && value.failedAttempt.registration_generation === 3);
  await stop(failure);
  const terminalCounts = await storage.query('SELECT state, count(*)::int AS count FROM workflow_attempts WHERE target_namespace = $1 GROUP BY state ORDER BY state', [namespace]);
  await step('B5', 'Prove terminal failure is not duplicated or re-enqueued', async () => ({ terminalCounts, activeQueue: (await storage.query('SELECT count(*)::int AS count FROM workflow_queue WHERE target_namespace = $1 AND active', [namespace]))[0].count }), (value) => value.terminalCounts.some((row) => row.state === 'failed' && row.count === 1) && value.activeQueue === 0);
  const registrationRow = (await storage.query('SELECT lifecycle, registration_generation FROM workflow_worker_registrations WHERE worker_instance = $1 ORDER BY registration_generation DESC LIMIT 1', [workerInstance]))[0];
  await step('B6', 'Read back replacement registration teardown', async () => ({ httpStatus: registration.status, registration: registration.body?.result, row: registrationRow }), (value) => value.httpStatus === 200 && value.registration?.status === 'created' && value.row.lifecycle === 'revoked' && value.row.registration_generation === 3);
  await stop(server);
  await cleanupWorkflow();
  await step('T1', 'Prove all worker/recovery fixtures are absent after teardown', async () => ({ namespace: await storage.query('SELECT name FROM namespaces WHERE name = $1', [namespace]), targets: await storage.query('SELECT target_logical_id FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]), attempts: await storage.query('SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1', [namespace]), workers: await storage.query('SELECT worker_instance FROM workflow_worker_registrations WHERE worker_instance = $1', [workerInstance]) }), (value) => value.namespace.length === 0 && value.targets.length === 0 && value.attempts.length === 0 && value.workers.length === 0);
} finally {
  for (const child of [...children]) await stop(child).catch(() => undefined);
  await cleanupWorkflow().catch(() => undefined);
  await built?.close().catch(() => undefined);
  await storage?.close().catch(() => undefined);
}

const required = ['H1', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'T1'];
const success = required.every((id) => steps.get(id) === true);
console.log(`${success ? 'PROVEN' : 'NOT PROVEN'} B0053_C13_WORKER_RECOVERY [${required.join(', ')}]`);
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);