#!/usr/bin/env node
import { randomUUID } from 'node:crypto';
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { createContext } from '../../src/core/cli/ContextFactory.ts';
import { InMemoryModuleRegistry } from '../../src/core/modules/moduleRegistry.ts';
import { vdbDomainModule } from '../../modules/sdlc/index.mjs';

const auditDatabase = auditDatabaseFromArgv(process.argv);
const strict = process.argv.includes('--strict');
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const namespace = `p977_${suffix}`;
const root = process.cwd();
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
  P9_77_I1: { description: 'The existing P7 decomposer accepts only an exact eligible repository-scoped target and returns proposal-only bounded successors.', required: ['H1', 'B1', 'N5'] },
  P9_77_I2: { description: 'Exact upstream provenance and repository scope survive decomposition without conversion to prose-only references.', required: ['B1', 'B2'] },
  P9_77_I3: { description: 'Oversized, cyclic, incoherent, and cross-repository decomposition fail closed or split into bounded dependency-ordered batches.', required: ['B3', 'N1', 'N2', 'N3'] },
  P9_77_UC33: { description: 'A small bounded planned-commit proposal is returned.', required: ['B1'] },
  P9_77_UC34: { description: 'An oversized proposal is split into bounded batches rather than silently accepted as one executable commit.', required: ['B3'] },
  P9_77_UC35: { description: 'Circular dependency input is rejected.', required: ['N1'] },
  P9_77_UC36: { description: 'Cross-repository successor input is rejected.', required: ['N2'] },
  P9_77_UC54: { description: 'The P7 decomposer remains proposal-only and cannot execute, dispatch, finalize, accept, allocate criteria, or claim coverage.', required: ['B1', 'N4'] },
  P9_77_TEARDOWN: { description: 'The generated PostgreSQL namespace and records are absent after teardown.', required: ['T1', 'T2'] },
};

let storage;
let built;
let command;

const ref = (logicalId, namespaceValue = namespace) => ({ namespace: namespaceValue, logicalId, recordId: `${logicalId}-v1`, version: 1 });
const repository = ref('repository');
const input = (overrides = {}) => ({
  ready: true,
  target: { ...ref('work-item'), repositoryRef: repository, branch: 'main' },
  mapping: { criterionId: 'AC-1-focused', invariantId: 'INV-1', testCaseId: 'test-case', testStepId: 'STEP-1', checkpointId: 'CP-1' },
  exactRefs: [ref('requirement'), ref('criterion'), ref('design-spec'), ref('test-case'), ref('test-step'), ref('checkpoint')],
  provenance: { producer: 'p9-77-audit', version: '1', inputDigest: `sha256:${'a'.repeat(64)}` },
  successors: [{ id: 'commit-1', dependencyIds: [], repositoryRef: repository, exactRefs: [ref('requirement'), ref('criterion'), ref('test-case')] }],
  executionPackageDraft: { instructions: ['Apply the bounded change.', 'Run the declared validation checkpoints.'], validationCheckpoints: ['npm test'], stopContract: 'Stop on changed inputs.' },
  ...overrides,
});

async function step(id, title, purpose, operation, checks, proves = []) {
  let output; let error;
  try { output = await operation(); } catch (caught) { error = caught; output = { message: caught?.message, code: caught?.code, reasonCode: caught?.reasonCode }; }
  const assertionResults = checks.map(([label, check]) => { let passed = false; try { passed = Boolean(check(output)); } catch {} console.log(`${passed ? 'PASS' : 'FAIL'} ${id}: ${label}`); return passed; });
  const passed = !error && assertionResults.every(Boolean);
  steps.set(id, { passed, title, purpose });
  if (passed) for (const invariant of proves) invariants[invariant].evidence = [...(invariants[invariant].evidence ?? []), id];
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id}: ${title}`);
  if (error) console.log(JSON.stringify(output));
  return output;
}

async function setup() {
  storage = new PostgresStorageProvider(config);
  await storage.migrate();
  const registry = new InMemoryModuleRegistry();
  registry.register({ module: vdbDomainModule, source: { moduleId: 'sdlc', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: `${root}/modules/sdlc`, canonicalSourceLocation: `${root}/modules/sdlc`, entrypoint: 'index.mjs', apiVersion: 1, verifiedAt: new Date().toISOString(), discovery: 'bootstrap-configured' } });
  built = createContext({ config, storage, namespace, moduleRegistry: registry, dryRun: false, jsonMode: true });
  await built.context.namespaces.create(namespace, 'P9-77 focused decomposer composition audit');
  const commands = await vdbDomainModule.createCommands({ moduleId: 'sdlc', moduleVersion: '1.0.0', moduleRoot: `${root}/modules/sdlc`, config });
  command = commands.find((candidate) => candidate.name === 'sdlc role decompose');
  if (!command) throw new Error('P9_77_DECOMPOSER_COMMAND_MISSING');
}

async function audit() {
  await step('H1', 'Discover existing P7 focused decomposer command', 'The supported SDLC public command exposes a closed proposal-only input contract.', async () => ({ name: command.name, inputSchema: command.inputSchema, provider: 'sdlc.focused-decomposer' }), [
    ['command identity', (output) => output.name === 'sdlc role decompose'],
    ['closed schema', (output) => output.inputSchema.additionalProperties === false],
    ['exact required fields', (output) => ['target', 'mapping', 'exactRefs', 'provenance', 'ready', 'successors'].every((key) => output.inputSchema.required.includes(key))],
  ], ['P9_77_I1']);

  await step('B1', 'Propose one bounded planned-commit successor', 'A current exact repository-scoped target produces a proposal with exact mappings, bounded successor, and no authority.', async () => command.run(input(), built.context), [
    ['proposal status', (output) => output.status === 'proposal'],
    ['exact mappings preserved', (output) => output.exactRefs.length === 6 && output.successors[0].exactRefs.some((refValue) => refValue.logicalId === 'criterion')],
    ['proposal authority denied', (output) => Object.values(output.authority).every((value) => value === false)],
    ['bounded draft remains non-final', (output) => output.executionPackageDraft.finalized === undefined && output.executionPackageDraft.executionEvidence === undefined],
  ], ['P9_77_I1', 'P9_77_I2', 'P9_77_UC33', 'P9_77_UC54']);

  await step('B2', 'Preserve repository and provenance identity', 'Nested successor refs retain the exact repository and upstream immutable refs rather than prose substitutions.', async () => command.run(input(), built.context), [
    ['repository exact', (output) => output.target.repositoryRef.recordId === repository.recordId && output.successors[0].repositoryRef.recordId === repository.recordId],
    ['provenance exact', (output) => output.provenance.inputDigest === `sha256:${'a'.repeat(64)}` && output.handoffDigest.startsWith('sha256:')],
  ], ['P9_77_I2']);

  await step('B3', 'Split oversized proposal into bounded batches', 'Twenty-one successors are retained as proposal data and split into batches of at most twenty.', async () => command.run(input({ successors: Array.from({ length: 21 }, (_, index) => ({ id: `commit-${index}`, dependencyIds: [], repositoryRef: repository, exactRefs: [ref('requirement')] })) }), built.context), [
    ['proposal remains bounded', (output) => output.status === 'proposal' && output.successors.length === 21],
    ['batches are bounded', (output) => output.successorBatches.length === 2 && output.successorBatches[0].length === 20 && output.successorBatches[1].length === 1],
  ], ['P9_77_I3', 'P9_77_UC34']);

  await step('N1', 'Reject circular successor dependencies', 'A cycle fails closed before any executable package can be inferred.', async () => command.run(input({ successors: [{ id: 'a', dependencyIds: ['b'], repositoryRef: repository, exactRefs: [ref('requirement')] }, { id: 'b', dependencyIds: ['a'], repositoryRef: repository, exactRefs: [ref('requirement')] }] }), built.context), [['cycle rejected', (output) => output.status === 'rejected' && output.reasons.includes('SUCCESSOR_DEPENDENCY_CYCLE')]], ['P9_77_I3', 'P9_77_UC35']);
  await step('N2', 'Reject cross-repository successor', 'A successor outside the exact repository scope fails closed.', async () => command.run(input({ successors: [{ id: 'foreign', dependencyIds: [], repositoryRef: ref('other-repository', 'other'), exactRefs: [ref('requirement')] }] }), built.context), [['cross-repository rejected', (output) => output.status === 'rejected' && output.reasons.includes('CROSS_REPOSITORY_UNSUPPORTED')]], ['P9_77_I3', 'P9_77_UC36']);
  await step('N3', 'Reject unknown dependency and ineligible target', 'Incoherent dependency and upstream-ineligible inputs do not silently become proposals.', async () => ({ unknown: await command.run(input({ successors: [{ id: 'commit-1', dependencyIds: ['missing'], repositoryRef: repository, exactRefs: [ref('requirement')] }] }), built.context), ineligible: await command.run(input({ ready: false }), built.context) }), [['unknown dependency rejected', (output) => output.unknown.reasons.includes('SUCCESSOR_DEPENDENCY_UNKNOWN')], ['ineligible rejected', (output) => output.ineligible.reasons.includes('UPSTREAM_ELIGIBILITY_REQUIRED')]], ['P9_77_I3']);
  await step('N5', 'Reject non-exact repository target', 'A target without an exact current repository branch cannot enter the focused decomposer.', async () => command.run(input({ target: { ...input().target, branch: '' } }), built.context), [['target scope rejected', (output) => output.status === 'rejected' && output.reasons.includes('EXACT_TARGET_SCOPE_REQUIRED')]], ['P9_77_I1']);
  await step('N4', 'Reject execution/finalization authority', 'The proposal path cannot execute, dispatch, accept, allocate criteria, or claim coverage.', async () => command.run(input({ execute: true, executionPackageDraft: { instructions: ['run'], finalized: true } }), built.context), [['authority rejected', (output) => output.status === 'rejected' && output.reasons.includes('ROLE_AUTHORITY_FORBIDDEN')]], ['P9_77_UC54']);
}

async function teardown() {
  if (built) await built.context.namespaces.delete(namespace, true).catch(() => undefined);
  if (built) await built.close().catch(() => undefined);
  const check = new PostgresStorageProvider(config);
  try {
    await step('T1', 'Delete generated P9-77 namespace', 'Remove the disposable namespace through the generic namespace service.', async () => ({ namespace }), [['namespace generated', (output) => output.namespace.startsWith('p977_')]], ['P9_77_TEARDOWN']);
    await step('T2', 'Prove generated state absent', 'Fresh PostgreSQL queries prove namespace and records are absent after teardown.', async () => ({ namespaces: await check.query('SELECT name FROM namespaces WHERE name = $1', [namespace]), records: await check.query('SELECT logical_id FROM logical_records WHERE namespace = $1', [namespace]) }), [['state absent', (output) => output.namespaces.length === 0 && output.records.length === 0]], ['P9_77_TEARDOWN']);
  } finally { await check.close(); }
}

console.log(`P9-77 Existing P7 Focused Decomposer Composition Audit\nFixture: ${namespace}\nMode: ${strict ? 'strict' : 'report'}\nPostgreSQL: disposable/provider-free\nScope: existing P7 proposal composition, exact provenance, bounded dependency decomposition, authority negatives, and teardown.\nNon-goals: planned-commit finalization, P6 readiness, execution, dispatch, acceptance, evidence, live providers, module-private DDL.`);
try { await setup(); await audit(); } catch (error) { console.error(`P9-77 audit failure: ${error instanceof Error ? error.stack : String(error)}`); } finally { try { await teardown(); } catch (error) { console.error(`P9-77 teardown failure: ${error instanceof Error ? error.stack : String(error)}`); } }
let success = true; for (const [id, item] of Object.entries(invariants)) { const proven = item.required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${item.required.join(', ')}] — ${item.description}`); success &&= proven; } console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`); if (strict && !success) process.exit(1);