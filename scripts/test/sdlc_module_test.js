#!/usr/bin/env node
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
const databaseArgs = auditDatabaseArgs(auditDatabase);

/** Strict operator proof for the trusted SDLC module's real CLI surface. */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { disablePersistedModule } from './support/disable_persisted_module.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'src', 'cli', 'main.ts');
const STRICT = process.argv.includes('--strict');
const suffix = `${Date.now()}${process.pid}`;
const namespace = `sdlc_module_audit_${suffix}`;
const missingSourceNamespace = `sdlc_module_missing_source_${suffix}`;
const ids = { requirement: `requirement_${suffix}`, parent: `work_parent_${suffix}`, child: `work_child_${suffix}` };
const fixture = mkdtempSync(join(tmpdir(), 'vector-sdlc-module-audit-'));
const modulesDir = join(fixture, 'modules');
const moduleDir = join(modulesDir, 'sdlc');
const audit = [];
let fixtureCreated = false;

const INVARIANTS = {
  SDLC_HELP_SURFACES: { description: 'The installed SDLC family and every façade command are discoverable through the actual CLI.', required: ['H1', 'H2', 'H3', 'H4', 'H5'] },
  SDLC_FACADES_ROUTE_TO_GOVERNED_SERVICES: { description: 'Trusted SDLC add, relate, audit, and context façades route through the loaded runtime and return machine-readable output.', required: ['I1', 'B3', 'B4', 'B5', 'B6', 'B7'] },
  SDLC_INVALID_ENDPOINT_REJECTS_WITHOUT_PERSISTENCE: { description: 'An invalid SDLC relationship endpoint is rejected and the subsequent read retains only the valid authored edge.', required: ['B3', 'B4', 'N1', 'R1'] },
  SDLC_CYCLE_REJECTS_WITHOUT_PERSISTENCE: { description: 'A closing work-decomposition cycle is rejected and the subsequent read proves no reverse edge was persisted.', required: ['B5', 'N2', 'R2'] },
  SDLC_FIXTURES_ARE_TORN_DOWN: { description: 'The generated namespace is deleted and its absence is verified after the operator audit.', required: ['T1', 'T2', 'T5', 'T6', 'T7'] },
  SDLC_MISSING_ACTIVE_SOURCE_FAILS_CLOSED: { description: 'A retained active installation rejects a fresh CLI startup when its trusted source is missing.', required: ['N3'] },
};

function parseJson(text) {
  for (let offset = text.indexOf('{'); offset >= 0; offset = text.indexOf('{', offset + 1)) {
    try { return JSON.parse(text.slice(offset)); } catch { /* seek the final JSON envelope */ }
  }
  return undefined;
}

function quote(value) { return /^[a-zA-Z0-9_./:-]+$/.test(value) ? value : JSON.stringify(value); }

function call(step) {
  console.log(`\n${'-'.repeat(100)}\nSTEP ${step.id}: ${step.title}\n${'-'.repeat(100)}`);
  console.log(`Purpose: ${step.purpose}`);
  console.log(`Command under test: vector ${step.args.map(quote).join(' ')}`);
  // yargs parses global options reliably before a nested command; keeping this
  // at the front makes I1's diagnostics available when startup/migration fails.
  const args = step.verbose ? ['--verbose', ...step.args] : step.args;
  const result = spawnSync(TSX, [CLI, '--local', ...args, ...databaseArgs], { cwd: fixture, encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0' } });
  const stdout = result.stdout || '';
  const stderr = result.stderr || '';
  const exitCode = typeof result.status === 'number' ? result.status : 1;
  const json = parseJson(stdout) ?? parseJson(stderr);
  let passed = exitCode === step.expectExit;
  const checks = exitCode === step.expectExit ? [] : [`FAIL :: expected exit ${step.expectExit}, received ${exitCode}`];
  for (const check of step.checks) {
    try {
      const ok = check.test({ json, stdout, stderr, exitCode });
      checks.push(`${ok ? 'PASS' : 'FAIL'} :: ${check.label}`);
      passed &&= ok;
    } catch (error) {
      checks.push(`FAIL :: ${check.label} (threw ${error instanceof Error ? error.message : String(error)})`);
      passed = false;
    }
  }
  console.log(`--- STDOUT ---\n${stdout.trim() || '(empty)'}\n--- STDERR ---\n${stderr.trim() || '(empty)'}\n--- EXIT CODE ---\n${exitCode}`);
  console.log(`Checks:\n${checks.map((check) => `- ${check}`).join('\n')}`);
  audit.push({ id: step.id, title: step.title, passed, checks });
  return { json, passed };
}

function databaseConfig() { return { host: auditDatabase.host, port: Number(auditDatabase.port), database: auditDatabase.database, user: auditDatabase.user, password: auditDatabase.password, ssl: auditDatabase.ssl }; }

function integrity(directory) {
  const files = [];
  const visit = (dir, prefix = '') => { for (const name of readdirSync(dir).sort((left, right) => left.localeCompare(right))) { const path = join(dir, name); const relative = prefix ? `${prefix}/${name}` : name; if (statSync(path).isDirectory()) visit(path, relative); else files.push([relative, path]); } };
  visit(directory);
  const hash = createHash('sha256');
  for (const [name, path] of files) { const data = readFileSync(path); hash.update(`${Buffer.byteLength(name)}:${name}:${data.byteLength}:`); hash.update(data); }
  return `sha256:${hash.digest('hex')}`;
}

function printSummary() {
  console.log(`\n${'='.repeat(100)}\nSDLC Module Operator Audit Summary\n${'='.repeat(100)}`);
  for (const item of audit) console.log(`${item.passed ? 'PASS' : 'FAIL'} :: STEP ${item.id}: ${item.title}\n  ${item.checks.join(' | ')}`);
  const states = Object.fromEntries(Object.entries(INVARIANTS).map(([id, invariant]) => [id, invariant.required.every((stepId) => audit.some((entry) => entry.id === stepId && entry.passed))]));
  console.log('\nInvariant Summary:');
  for (const [id, invariant] of Object.entries(INVARIANTS)) console.log(`${states[id] ? 'PROVEN' : 'NOT PROVEN'} :: ${id}\n  ${invariant.description}\n  Required evidence: ${invariant.required.join(', ')}`);
  const failed = audit.filter((item) => !item.passed).length;
  console.log(`\nStep totals => passed: ${audit.length - failed}, failed: ${failed}, total: ${audit.length}`);
  return { failed, allProven: Object.values(states).every(Boolean) };
}

async function disableFixtureModule() {
  const result = await disablePersistedModule(namespace, 'sdlc', databaseConfig());
  console.log(`\nT0: disable temporary persisted module\nPASS status=${result.status}`);
  return result;
}

async function cleanup() {
  if (!fixtureCreated) return;
  if (!statSync(moduleDir, { throwIfNoEntry: false })) cpSync(join(ROOT, 'modules', 'sdlc'), moduleDir, { recursive: true });
  await disablePersistedModule(missingSourceNamespace, 'sdlc', databaseConfig());
  await disableFixtureModule();
  call({ id: 'T-EMERGENCY', title: 'Emergency fixture cleanup', purpose: 'Avoid leaving a generated namespace after an unexpected audit failure.', args: ['namespace', 'delete', namespace, '--force', '--json'], expectExit: 0, checks: [{ label: 'generated namespace deleted', test: ({ json }) => json?.deleted === true }] });
  call({ id: 'T-EMERGENCY-MISSING', title: 'Emergency negative fixture cleanup', purpose: 'Avoid leaving the retained-source negative namespace after an unexpected audit failure.', args: ['namespace', 'delete', missingSourceNamespace, '--force', '--json'], expectExit: 0, checks: [{ label: 'negative fixture namespace deleted', test: ({ json }) => json?.deleted === true }] });
  fixtureCreated = false;
}

async function main() {
  cpSync(join(ROOT, 'modules'), modulesDir, { recursive: true });
  const digest = integrity(moduleDir);
  writeFileSync(join(fixture, '.vdbrc.json'), JSON.stringify({ database: databaseConfig(), modules: { trustedLocalRoots: [moduleDir], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [{ moduleId: 'sdlc', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: moduleDir, entrypoint: 'index.mjs', sourceIntegrity: digest }] } }));
  console.log('SDLC Module Operator Audit');
  console.log(`Mode: ${STRICT ? 'strict' : 'report'}`);
  console.log(`Repository: ${ROOT}`);
  console.log(`Fixture: ${fixture}`);
  console.log(`Namespace: ${namespace}`);
  console.log(`Runtime context: trusted copied SDLC module, sha256 integrity ${digest}, fresh CLI process per command.`);
  console.log('Scope: SDLC help, trusted installation/reload, facade routing, machine-readable results, invalid endpoint/cycle rejection, read-after-rejection non-persistence, and teardown.');
  console.log('Non-goals: module trust implementation, generic relationship policy coverage, performance thresholds, and Phase 2+ vocabulary.');
  try {
    const requirementPayload = JSON.stringify({ kind: 'functional', status: 'active', acceptanceCriteria: [{ id: 'AC-1', statement: 'The audit can create governed SDLC records.' }] });
    const workPayload = JSON.stringify({ kind: 'task', status: 'open' });
    const common = ['--namespace', namespace, '--json'];
    const setupSteps = [
      { id: 'B1', title: 'Create isolated audit namespace', purpose: 'Contain every SDLC fixture for this run.', args: ['namespace', 'create', namespace, '--json'], expectExit: 0, checks: [{ label: 'created the exact namespace', test: ({ json }) => json?.name === namespace }] },
      { id: 'I1', title: 'Install trusted SDLC candidate', purpose: 'Persist the copied trusted SDLC module so later fresh CLI processes reload its commands and policies.', args: ['module', 'install', 'sdlc', ...common], verbose: true, expectExit: 0, checks: [{ label: 'installation returns verified SDLC provenance', test: ({ json }) => json?.outcome === 'installed' && json?.installation?.moduleId === 'sdlc' && json?.installation?.sourceIntegrity === digest }] },
    ];
    for (const step of setupSteps) { const result = call(step); if (step.id === 'B1') fixtureCreated = result.passed; }
    const steps = [
      { id: 'H1', title: 'Discover SDLC command family', purpose: 'Expose the installed module family command surface.', args: ['sdlc', '--help'], expectExit: 0, checks: [{ label: 'family help names all SDLC façades', test: ({ stdout }) => ['sdlc add', 'sdlc relate', 'sdlc audit', 'sdlc context'].every((command) => stdout.includes(command)) }] },
      ...[['H2', 'add'], ['H3', 'relate'], ['H4', 'audit'], ['H5', 'context']].map(([id, command]) => ({ id, title: `Discover sdlc ${command} help`, purpose: 'Expose the nested SDLC facade input surface.', args: ['sdlc', command, '--help'], expectExit: 0, checks: [{ label: `help renders vector sdlc ${command}`, test: ({ stdout }) => stdout.includes(`vector sdlc ${command}`) }] })),
      { id: 'B2', title: 'Add governed SDLC records', purpose: 'Route SDLC add through generic record validation for requirement and work-item schemas.', args: ['sdlc', 'add', '--type', 'requirement', '--logical-id', ids.requirement, '--title', 'Audit requirement', '--payload', requirementPayload, ...common], expectExit: 0, checks: [{ label: 'creates requirement with SDLC schema provenance', test: ({ json }) => json?.logicalId === ids.requirement && json?.logicalType === 'requirement' && json?.schemaProvenance?.moduleId === 'sdlc' }] },
      { id: 'B3', title: 'Add first SDLC work item', purpose: 'Create the source of the recursive governed relation.', args: ['sdlc', 'add', '--type', 'work-item', '--logical-id', ids.parent, '--title', 'Parent work', '--payload', workPayload, ...common], expectExit: 0, checks: [{ label: 'creates parent work item', test: ({ json }) => json?.logicalId === ids.parent && json?.logicalType === 'work-item' }] },
      { id: 'B4', title: 'Add second SDLC work item', purpose: 'Create the target of the recursive governed relation.', args: ['sdlc', 'add', '--type', 'work-item', '--logical-id', ids.child, '--title', 'Child work', '--payload', workPayload, ...common], expectExit: 0, checks: [{ label: 'creates child work item', test: ({ json }) => json?.logicalId === ids.child && json?.logicalType === 'work-item' }] },
      { id: 'B5', title: 'Create valid SDLC decomposition', purpose: 'Route sdlc relate through governed mutation and persist the permitted recursive edge.', args: ['sdlc', 'relate', ids.parent, ids.child, '--predicate', 'decomposes', ...common], expectExit: 0, checks: [{ label: 'returns a governed SDLC relationship receipt', test: ({ json }) => json?.relationship?.relationshipType === 'decomposes' && json?.definition?.source?.moduleId === 'sdlc' && json?.receipt?.source?.logicalId === ids.parent && json?.receipt?.target?.logicalId === ids.child }] },
      { id: 'N1', title: 'Reject invalid SDLC endpoint pair', purpose: 'Prove an allowed predicate cannot bypass its module-owned endpoint policy.', args: ['sdlc', 'relate', ids.requirement, ids.parent, '--predicate', 'implements', ...common], expectExit: 1, checks: [{ label: 'returns the governed contract violation', test: ({ json }) => json?.error === 'RELATIONSHIP_CONTRACT_INVALID' && json?.details?.violations?.some((violation) => violation.code === 'RELATIONSHIP_SOURCE_TYPE_INVALID') && json?.details?.violations?.some((violation) => violation.code === 'RELATIONSHIP_TARGET_TYPE_INVALID') }] },
      { id: 'R1', title: 'Read after invalid endpoint rejection', purpose: 'Prove the rejected write did not add an edge.', args: ['relate', ids.parent, '--namespace', namespace, '--list', '--json'], expectExit: 0, checks: [{ label: 'only the valid decomposition remains', test: ({ json }) => json?.relationships?.length === 1 && json.relationships[0]?.relationshipType === 'decomposes' && json.relationships[0]?.toRefId === ids.child }] },
      { id: 'N2', title: 'Reject decomposition cycle', purpose: 'Prove the SDLC acyclic policy rejects the closing recursive edge.', args: ['sdlc', 'relate', ids.child, ids.parent, '--predicate', 'decomposes', ...common], expectExit: 1, checks: [{ label: 'returns the governed cycle violation', test: ({ json }) => json?.error === 'RELATIONSHIP_CONTRACT_INVALID' && json?.details?.violations?.some((violation) => violation.code === 'RELATIONSHIP_CYCLE_DETECTED') }] },
      { id: 'R2', title: 'Read after cycle rejection', purpose: 'Prove the rejected cycle edge did not persist.', args: ['relate', ids.child, '--namespace', namespace, '--list', '--json'], expectExit: 0, checks: [{ label: 'child has only the incoming valid decomposition and no closing edge', test: ({ json }) => json?.relationships?.length === 1 && json.relationships[0]?.fromRefId === ids.parent && json.relationships[0]?.toRefId === ids.child }] },
      { id: 'B6', title: 'Render bounded SDLC context', purpose: 'Route sdlc context through loaded typed traversal and return the related current state.', args: ['sdlc', 'context', ids.parent, '--max-depth', '1', '--max-nodes', '2', '--max-paths', '1', ...common], expectExit: 0, checks: [{ label: 'returns the requested bounds and child path', test: ({ json }) => json?.anchor === ids.parent && json?.bounds?.maxDepth === 1 && json?.paths?.some((path) => path?.nodes?.at(-1) === ids.child) }] },
      { id: 'B7', title: 'Run SDLC audit facade', purpose: 'Route sdlc audit to the module provider and return a machine-readable report.', args: ['sdlc', 'audit', '--strict', ...common], expectExit: 0, checks: [{ label: 'returns severity summary and stable findings array', test: ({ json }) => typeof json?.summary?.error === 'number' && Array.isArray(json?.findings) }] },
    ];
    for (const step of steps) call(step);
    await disableFixtureModule();
    const teardown = call({ id: 'T1', title: 'Delete generated namespace', purpose: 'Remove all module-audit records and relationships after disabling the temporary runtime installation.', args: ['namespace', 'delete', namespace, '--force', '--json'], expectExit: 0, checks: [{ label: 'namespace deletion confirmed', test: ({ json }) => json?.name === namespace && json?.deleted === true }] });
    fixtureCreated = !teardown.passed;
    call({ id: 'T2', title: 'Verify generated namespace absence', purpose: 'Prove no generated SDLC fixture survived the audit.', args: ['namespace', 'list', '--json'], expectExit: 0, checks: [{ label: 'namespace is absent', test: ({ json }) => !json?.namespaces?.some((entry) => entry.name === namespace) }] });

    call({ id: 'T3', title: 'Create retained-source negative fixture', purpose: 'Install a second active local module so missing-source startup can be tested independently.', args: ['namespace', 'create', missingSourceNamespace, '--json'], expectExit: 0, checks: [{ label: 'negative fixture namespace created', test: ({ json }) => json?.name === missingSourceNamespace }] });
    call({ id: 'T4', title: 'Install active module for missing-source rejection', purpose: 'Retain an active persisted installation while the trusted source is still present.', args: ['module', 'install', 'sdlc', '--namespace', missingSourceNamespace, '--json'], expectExit: 0, checks: [{ label: 'negative fixture installation is active', test: ({ json }) => json?.installation?.status === 'active' }] });
    rmSync(moduleDir, { recursive: true, force: true });
    call({ id: 'N3', title: 'Reject fresh CLI startup after active source removal', purpose: 'Prove an active persisted installation fails closed when its trusted local source is missing.', args: ['namespace', 'list', '--json'], expectExit: 1, checks: [{ label: 'missing trusted source is rejected', test: ({ stdout, stderr }) => `${stdout}\n${stderr}`.includes('MODULE_SOURCE_REJECTED') }] });
    cpSync(join(ROOT, 'modules', 'sdlc'), moduleDir, { recursive: true });
    await disablePersistedModule(missingSourceNamespace, 'sdlc', databaseConfig());
    call({ id: 'T5', title: 'Delete restored negative fixture', purpose: 'Remove the retained installation after restoring its trusted source.', args: ['namespace', 'delete', missingSourceNamespace, '--force', '--json'], expectExit: 0, checks: [{ label: 'negative fixture namespace deleted', test: ({ json }) => json?.name === missingSourceNamespace && json?.deleted === true }] });
    call({ id: 'T6', title: 'Verify negative fixture absence', purpose: 'Prove no retained-source test namespace survived teardown.', args: ['namespace', 'list', '--json'], expectExit: 0, checks: [{ label: 'negative fixture namespace is absent', test: ({ json }) => !json?.namespaces?.some((entry) => entry.name === missingSourceNamespace) }] });
    rmSync(fixture, { recursive: true, force: true });
    audit.push({ id: 'T7', title: 'Verify temporary source absence', passed: !existsSync(fixture), checks: [`${!existsSync(fixture) ? 'PASS' : 'FAIL'} :: temporary fixture source removed after all fresh CLI teardown commands`] });
  } catch (error) {
    audit.push({ id: 'HARNESS', title: 'Unexpected harness error', passed: false, checks: [`FAIL :: ${error instanceof Error ? error.stack : String(error)}`] });
  } finally {
    await cleanup();
    const { failed, allProven } = printSummary();
    rmSync(fixture, { recursive: true, force: true });
    if (STRICT && (failed > 0 || !allProven)) process.exitCode = 1;
  }
}

main();