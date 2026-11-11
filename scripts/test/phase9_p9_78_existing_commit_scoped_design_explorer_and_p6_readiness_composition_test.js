#!/usr/bin/env node
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { createContext } from '../../src/core/cli/ContextFactory.ts';
import { InMemoryModuleRegistry } from '../../src/core/modules/moduleRegistry.ts';
import { vdbDomainModule } from '../../modules/sdlc/index.mjs';
import { sdlcFocusedRoleProviders } from '../../modules/sdlc/src/FocusedRoleProviders.mjs';
import { sdlcPlannedCommitContextProvider } from '../../modules/sdlc/src/SdlcPlannedCommitContextProvider.mjs';
import { createSdlcPlannedCommitReadinessProvider } from '../../modules/sdlc/src/SdlcPlannedCommitReadinessProvider.mjs';
import { sdlcPlannedCommitTargetProvider } from '../../modules/sdlc/src/SdlcPlannedCommitTargetProvider.mjs';

const auditDatabase = auditDatabaseFromArgv(process.argv);
const strict = process.argv.includes('--strict');
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const namespace = `p978_${suffix}`;
const root = process.cwd();
const digest = `sha256:${'a'.repeat(64)}`;
const config = {
  provider: 'postgresql',
  database: { host: auditDatabase.host, port: Number(auditDatabase.port), database: auditDatabase.database, user: auditDatabase.user, password: auditDatabase.password, ssl: auditDatabase.ssl },
  embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 },
  logging: { level: 'error', format: 'text' },
  modules: { trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] },
  cwd: root,
  resolvedAt: new Date(),
};

const steps = new Map();
const invariants = {
  P9_78_I1: { description: 'Existing P7 design exploration is composed only for an exact planned-commit/repository/base-snapshot scope and remains distinct from product design-spec.', required: ['H1', 'B1', 'B2', 'N3'] },
  P9_78_I2: { description: 'Exact upstream and commit-design provenance reaches the existing P6 context/readiness providers without mutable prose substitution.', required: ['B1', 'B2', 'N1', 'N2'] },
  P9_78_I3: { description: 'Existing P6 finalization/readiness remains authoritative; missing or stale exact inputs fail closed and Phase 09 cannot override them.', required: ['B2', 'N1', 'N2', 'N3'] },
  P9_78_UC19: { description: 'Repository and base snapshot constraints are exact.', required: ['B1', 'N3'] },
  P9_78_UC33_37: { description: 'Bounded commit context retains validation and rollback/stop requirements.', required: ['B2'] },
  P9_78_UC52: { description: 'Product design-spec and existing commit-scoped design-brief remain semantically distinct.', required: ['B1', 'B2'] },
  P9_78_UC54: { description: 'The downstream P6 target/context/readiness authority is reused without P9 execution or finalization authority.', required: ['B2', 'N3'] },
  P9_78_TEARDOWN: { description: 'Generated PostgreSQL namespace, fixture records, and temporary Git repository are absent after teardown.', required: ['T1', 'T2', 'T3'] },
};

let storage;
let built;
let explorerCommand;
let gitFixture;
const persisted = new Map();
const exact = (logicalId, recordId = `${logicalId}-v1`, version = 1) => ({ namespace, logicalId, recordId, version });
let planRef;
const packageRef = exact('execution-package');
const policyRef = exact('execution-policy');

function key(ref) { return `${ref.namespace}:${ref.logicalId}:${ref.recordId}:${ref.version}`; }
function remember(result, logicalType, payload) {
  const ref = { namespace: result.namespace, logicalId: result.logicalId, recordId: result.recordId, version: result.version };
  persisted.set(key(ref), { ref, logicalType, title: logicalType, payload });
  return ref;
}
function record(logicalType, logicalId, payload, title = logicalType) {
  return built.context.records.create({ namespace, logicalType, logicalId, title, payload, recordKind: 'internal' }).then((result) => remember(result, logicalType, payload));
}
function sourceReader(values, missingLogicalId = undefined) {
  const byKey = new Map(values.map((value) => [key(value.ref), value]));
  return { getExact: async (ref) => ref.logicalId === missingLogicalId ? null : byKey.get(key(ref)) ?? null };
}
function input(overrides = {}) {
  return {
    ready: true,
    target: { ...planRef, repositoryRef, branch: 'main' },
    mapping: { criterionId: 'AC-1', invariantId: 'INV-1', testStepId: 'STEP-1', checkpointId: 'CP-1' },
    exactRefs: [requirementRef, criterionRef, designSpecRef, testRef, repositoryRef, snapshotRef],
    provenance: { producer: 'p9-78-audit', version: '1', inputDigest: digest },
    citations: [{ ref: 'src/example.ts', line: 1 }],
    questions: [],
    ...overrides,
  };
}

let repositoryRef;
let snapshotRef;
let parentRef;
let requirementRef;
let criterionRef;
let designSpecRef;
let testRef;
let predecessorRef;
let contextRef;
let designBriefRef;
let records;
let plannedRecord;
let packageRecord;
let policyRecord;
let target;

async function step(id, title, purpose, operation, checks, proves = []) {
  let output;
  let error;
  try { output = await operation(); } catch (caught) { error = caught; output = { code: caught?.code, message: caught?.message, reasonCode: caught?.reasonCode }; }
  const assertions = checks.map(([label, check]) => { let passed = false; try { passed = Boolean(check(output)); } catch {} console.log(`${passed ? 'PASS' : 'FAIL'} ${id}: ${label}`); return passed; });
  const passed = !error && assertions.every(Boolean);
  steps.set(id, { passed, title, purpose });
  if (passed) for (const invariant of proves) invariants[invariant].evidence = [...(invariants[invariant].evidence ?? []), id];
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id}: ${title}`);
  if (error) console.log(`ERROR ${id}: ${JSON.stringify(output)}`);
  return output;
}

async function setup() {
  gitFixture = mkdtempSync(join(tmpdir(), 'p978-git-'));
  execFileSync('git', ['init', '--quiet', gitFixture]);
  execFileSync('git', ['-C', gitFixture, 'config', 'user.email', 'p978-audit@example.invalid']);
  execFileSync('git', ['-C', gitFixture, 'config', 'user.name', 'P9-78 Audit']);
  writeFileSync(join(gitFixture, 'README.md'), '# P9-78 exact base snapshot\n');
  execFileSync('git', ['-C', gitFixture, 'add', 'README.md']);
  execFileSync('git', ['-C', gitFixture, 'commit', '--quiet', '-m', 'P9-78 exact base snapshot']);
  const gitCommit = execFileSync('git', ['-C', gitFixture, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  storage = new PostgresStorageProvider(config);
  await storage.migrate();
  const registry = new InMemoryModuleRegistry();
  registry.register({ module: vdbDomainModule, source: { moduleId: 'sdlc', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: `${root}/modules/sdlc`, canonicalSourceLocation: `${root}/modules/sdlc`, entrypoint: 'index.mjs', apiVersion: 1, verifiedAt: new Date().toISOString(), discovery: 'bootstrap-configured' } });
  built = createContext({ config, storage, namespace, moduleRegistry: registry, dryRun: false, jsonMode: true });
  await built.context.namespaces.create(namespace, 'P9-78 existing design/readiness composition audit');
  const commands = await vdbDomainModule.createCommands({ moduleId: 'sdlc', moduleVersion: '1.0.0', moduleRoot: `${root}/modules/sdlc`, config });
  explorerCommand = commands.find((candidate) => candidate.name === 'sdlc role explore-design');
  if (!explorerCommand) throw new Error('P9_78_EXPLORER_COMMAND_MISSING');

  repositoryRef = await record('audit-fixture', 'repository', { kind: 'repository', branch: 'main' });
  snapshotRef = await record('audit-fixture', 'base-snapshot', { kind: 'code-snapshot', repository: repositoryRef, gitCommit });
  parentRef = await record('audit-fixture', 'work-item', { kind: 'work-item' });
  requirementRef = await record('audit-fixture', 'requirement', { criterionId: 'AC-1' });
  criterionRef = await record('audit-fixture', 'criterion', { requirement: requirementRef });
  designSpecRef = await record('audit-fixture', 'design-spec', { scope: 'product/system', proposalOnly: true });
  testRef = await record('audit-fixture', 'test-case', { stepId: 'STEP-1' });
  predecessorRef = await record('audit-fixture', 'predecessor', { kind: 'planned-commit' });
  contextRef = await record('audit-fixture', 'instruction-pack', { source: 'exact-upstream-context' });
  const plannedPayload = { status: 'planned', parentWorkItem: parentRef, acceptanceCriteria: [{ requirement: requirementRef, criterionId: 'AC-1' }], plannedTests: [{ test: testRef, stepId: 'STEP-1' }], changeBoundary: { locators: ['src/example.ts'] }, predecessors: [predecessorRef], repository: repositoryRef, branch: 'main', baseSnapshot: snapshotRef, executionPolicy: policyRef, executionPackage: packageRef, readinessInputs: { decisions: [], clarifications: [], contexts: [contextRef] }, rollbackBoundary: { description: 'Revert the bounded change.' }, completionPolicy: 'candidate-review-required', updatePolicy: { successorOn: ['requirement'], staleOn: ['baseSnapshot'], reapprovalOn: ['executionPolicy'] } };
  planRef = await record('planned-commit', 'planned-commit', plannedPayload, 'Exact planned commit');
  plannedRecord = persisted.get(key(planRef));
  designBriefRef = await record('design-brief', 'design-brief', { plannedCommit: planRef, repository: repositoryRef, baseSnapshot: snapshotRef, findings: [{ id: 'F-1', summary: 'Bounded commit design.' }], validationPlan: [testRef] }, 'Existing commit-scoped design brief');

  policyRecord = { ref: policyRef, logicalType: 'execution-policy-profile', payload: { policyId: 'p978-auto', minimumConfidence: 0.8, approvalMode: 'auto-eligible', requiredArtifacts: ['design-brief', 'execution-package'], evaluator: { id: 'sdlc-readiness', version: '1' }, budgets: { maxTokens: 100 } } };
  packageRecord = { ref: packageRef, logicalType: 'execution-package', payload: { plannedCommit: planRef, designBrief: designBriefRef, policy: policyRef, inputDigest: digest, instructions: ['Apply the bounded change.'], validationCheckpoints: [testRef], stopContract: 'Stop when exact inputs change.', inferenceProvenance: [{ producer: 'p9-78-audit', version: '1', inputDigest: digest, uncertainty: 'low', confidence: 0.95, disposition: 'informational' }] } };
  records = sourceReader([...persisted.values(), packageRecord, policyRecord]);
  target = await sdlcPlannedCommitTargetProvider.resolveTarget(plannedRecord);
  if (!target) throw new Error('P9_78_TARGET_PROVIDER_REJECTED_FIXTURE');
}

async function audit() {
  await step('H1', 'Discover existing P7 explorer and P6 providers', 'The supported SDLC module exposes the existing proposal command and exact P6 target/context/readiness providers; no P9 replacement is installed.', async () => ({ command: explorerCommand.name, explorer: sdlcFocusedRoleProviders.explorer.id, targetProvider: sdlcPlannedCommitTargetProvider.providerId, contextProvider: sdlcPlannedCommitContextProvider.providerId, readinessProvider: createSdlcPlannedCommitReadinessProvider().providerId }), [['public explorer command', (output) => output.command === 'sdlc role explore-design'], ['existing provider identities', (output) => output.explorer === 'sdlc.focused-design-explorer' && output.targetProvider === 'sdlc.planned-commit' && output.contextProvider === 'sdlc.planned-commit' && output.readinessProvider === 'sdlc.planned-commit']], ['P9_78_I1', 'P9_78_UC54']);
  await step('B1', 'Create exact commit-design proposal', 'The public P7 explorer receives exact planned-commit/repository/base-snapshot scope and preserves product design-spec provenance as refs.', async () => explorerCommand.run(input()), [['proposal status', (output) => output.status === 'proposal'], ['exact target scope', (output) => output.target.logicalId === planRef.logicalId && output.target.repositoryRef === repositoryRef && output.target.branch === 'main'], ['design-spec remains an exact source ref', (output) => output.exactRefs.some((ref) => key(ref) === key(designSpecRef))], ['attributed provenance preserved', (output) => output.provenance.inputDigest === digest]], ['P9_78_I1', 'P9_78_I2', 'P9_78_UC19', 'P9_78_UC52']);
  await step('B2', 'Compose existing P6 context and readiness', 'The exact planned-commit target selects the existing finalized package context and semantic readiness evaluator; commit design brief remains distinct from product design-spec.', async () => ({ context: await sdlcPlannedCommitContextProvider.compileContext(target, records), readiness: await createSdlcPlannedCommitReadinessProvider().evaluateReadiness(target, records) }), [['compiled exact package', (output) => output.context.status === 'compiled' && key(output.context.packageRef) === key(packageRef)], ['context preserves design brief and validation', (output) => output.context.inputRefs.some((ref) => key(ref) === key(designBriefRef)) && output.context.sections.some((section) => section.sectionId === 'validation')], ['readiness remains P6-owned', (output) => output.readiness.outcome === 'auto-dispatch' && output.readiness.evaluator.id === 'sdlc-readiness'], ['rollback/stop requirement retained', (output) => output.context.sections.some((section) => section.sectionId === 'stop-contract')]], ['P9_78_I1', 'P9_78_I2', 'P9_78_I3', 'P9_78_UC33_37', 'P9_78_UC52', 'P9_78_UC54']);
  await step('N1', 'Reject missing exact design input', 'Removing the exact commit design brief produces unverifiable P6 context/readiness instead of synthesized readiness.', async () => ({ context: await sdlcPlannedCommitContextProvider.compileContext(target, sourceReader([...persisted.values(), plannedRecord, packageRecord, policyRecord], designBriefRef.logicalId)), readiness: await createSdlcPlannedCommitReadinessProvider().evaluateReadiness(target, sourceReader([...persisted.values(), plannedRecord, packageRecord, policyRecord], designBriefRef.logicalId)) }), [['context fails closed', (output) => output.context.status === 'unverifiable'], ['readiness fails closed', (output) => output.readiness.outcome === 'unverifiable' && output.readiness.reasons.some((reason) => reason.code === 'EXACT_INPUT_UNRESOLVABLE')]], ['P9_78_I2', 'P9_78_I3']);
  const readinessProvider = createSdlcPlannedCommitReadinessProvider();
  await readinessProvider.evaluateReadiness(target, records);
  await step('N2', 'Mark changed exact input stale', 'The existing P6 readiness provider invalidates only the dependent exact target and returns stale on replay.', async () => ({ dirty: await readinessProvider.findDirtyTargets({ changedRefs: [designBriefRef], reasonCode: 'READINESS_INPUT_CHANGED' }), stale: await readinessProvider.evaluateReadiness(target, records) }), [['dependent target dirtied', (output) => output.dirty.length === 1 && key(output.dirty[0]) === key(planRef)], ['stale result is authoritative', (output) => output.stale.outcome === 'stale' && output.stale.reasons.some((reason) => reason.code === 'CITED_INPUT_CHANGED')]], ['P9_78_I3']);
  await step('N3', 'Reject scope loss and authority escalation', 'The existing P7 proposal boundary rejects missing branch scope and any execution/finalization request without mutating the durable fixture.', async () => ({ scope: sdlcFocusedRoleProviders.explorer.propose(input({ target: { ...input().target, branch: '' } })), authority: sdlcFocusedRoleProviders.explorer.propose(input({ execute: true })) }), [['scope rejected', (output) => output.scope.status === 'rejected' && output.scope.reasons.includes('EXACT_TARGET_SCOPE_REQUIRED')], ['authority rejected', (output) => output.authority.status === 'rejected' && output.authority.reasons.includes('ROLE_AUTHORITY_FORBIDDEN')], ['no execution authority exposed', (output) => output.authority.authority.canExecute === false && output.authority.authority.canAccept === false]], ['P9_78_I1', 'P9_78_I3', 'P9_78_UC19', 'P9_78_UC54']);
  await step('N4', 'Prove negative paths did not mutate fixture', 'Proposal and P6 rejection paths are read/evaluate-only and leave the generated source record count unchanged.', async () => ({ records: await storage.query('SELECT logical_id FROM logical_records WHERE namespace = $1 ORDER BY logical_id', [namespace]) }), [['source records remain bounded', (output) => output.records.length === persisted.size]], []);
}

async function teardown() {
  if (built) await built.context.namespaces.delete(namespace, true).catch(() => undefined);
  if (built) await built.close().catch(() => undefined);
  const check = new PostgresStorageProvider(config);
  try {
    await step('T1', 'Delete generated P9-78 namespace', 'Remove the disposable namespace through the generic namespace service.', async () => ({ namespace }), [['generated fixture identity', (output) => output.namespace.startsWith('p978_')]], ['P9_78_TEARDOWN']);
    await step('T2', 'Prove generated state absent', 'Fresh PostgreSQL queries prove namespace, records, versions, and relationships are absent after teardown.', async () => ({ namespaces: await check.query('SELECT name FROM namespaces WHERE name = $1', [namespace]), records: await check.query('SELECT logical_id FROM logical_records WHERE namespace = $1', [namespace]), versions: await check.query('SELECT record_id FROM record_versions WHERE namespace = $1', [namespace]), relationships: await check.query('SELECT relationship_id FROM relationships WHERE namespace = $1', [namespace]) }), [['all generated state absent', (output) => Object.values(output).every((rows) => rows.length === 0)]], ['P9_78_TEARDOWN']);
  } finally { await check.close(); }
  await step('T3', 'Prove temporary Git fixture absent', 'The exact temporary repository used for the base snapshot is removed after the audit.', async () => { const path = gitFixture; if (path) rmSync(path, { recursive: true, force: true }); return { path }; }, [['Git fixture absent', (output) => output.path && !existsSync(output.path)]], ['P9_78_TEARDOWN']);
}

console.log(`P9-78 Existing Commit-Scoped Design Explorer and P6 Readiness Composition Audit\nRepository: ${root}\nFixture: ${namespace}\nMode: ${strict ? 'strict' : 'report'}\nPostgreSQL: disposable/provider-free\nGit: fresh temporary repository/exact base commit\nScope: existing P7 explorer public proposal, exact repository/base provenance, existing P6 target/context/readiness composition, stale/missing-input fail-closed behavior, authority negatives, and teardown.\nNon-goals: new design-brief writer, planned-commit finalizer, readiness algorithm, private DDL, P8 execution, dispatch, merge/push/deploy, acceptance, live providers, or proving the separate P6 durable Workflow registration owner.`);
try { await setup(); await audit(); } catch (error) { console.error(`P9-78 audit failure: ${error instanceof Error ? error.stack : String(error)}`); } finally { try { await teardown(); } catch (error) { console.error(`P9-78 teardown failure: ${error instanceof Error ? error.stack : String(error)}`); } }
let success = true;
for (const [id, item] of Object.entries(invariants)) { const proven = item.required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${item.required.join(', ')}] — ${item.description}`); success &&= proven; }
for (const [id, item] of steps) console.log(`${item.passed ? 'PASS' : 'FAIL'} ${id}: ${item.title}`);
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);