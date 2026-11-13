#!/usr/bin/env node

/** Strict operator audit for the command-introspection family. */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { startManagedVectorServer } from './support/managed_vector_server.mjs';
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'src', 'cli', 'main.ts');
const DOMAIN_PROBE = join(ROOT, 'scripts', 'test', 'support', 'command_introspection_domain_probe.ts');
const STRICT = process.argv.includes('--strict');
const auditDatabase = auditDatabaseFromArgv(process.argv);
const databaseArgs = auditDatabaseArgs(auditDatabase);
const managedServer = await startManagedVectorServer({ database: auditDatabase });
process.once('exit', () => managedServer.stop());
process.once('SIGTERM', () => { managedServer.stop(); process.exit(143); });
const steps = [];
const invariants = {
  HELP_SURFACES_ARE_COMPLETE: ['H1', 'H2', 'H3'],
  REGISTRY_COMMANDS_ARE_DISCOVERABLE: ['B1', 'B2', 'B3', 'B4'],
  UNKNOWN_COMMANDS_ARE_MAPPED: ['N1'],
  LEGACY_COMMAND_SURFACE_UNCHANGED: ['H4', 'H5', 'B5'],
  CROSS_NAMESPACE_COMMANDS_ARE_DISCOVERABLE_AND_FAIL_CLOSED: ['H6', 'H7', 'B6', 'B7', 'N2'],
};

function parseJson(text) {
  try { return JSON.parse(text.trim()); } catch { return undefined; }
}

function run(id, args, expectedExit, assertions) {
  console.log(`\n${'-'.repeat(110)}\nSTEP ${id}`);
  console.log(`User-facing command: vector ${args.map(JSON.stringify).join(' ')}`);
  console.log(`Process invocation: ${TSX} ${CLI} ${args.map(JSON.stringify).join(' ')}`);
  const result = spawnSync(TSX, [CLI, ...args, ...databaseArgs], { cwd: ROOT, encoding: 'utf8' });
  const stdout = result.stdout ?? '';
  const stderr = result.stderr ?? '';
  const exit = typeof result.status === 'number' ? result.status : 1;
  const parsed = parseJson(stdout) ?? parseJson(stderr);
  console.log(`--- STDOUT ---\n${stdout.trim() || '(empty)'}\n--- STDERR ---\n${stderr.trim() || '(empty)'}\n--- EXIT ---\n${exit}`);
  let passed = exit === expectedExit;
  const evidence = [`${passed ? 'PASS' : 'FAIL'} exit ${exit} (expected ${expectedExit})`];
  for (const [label, assertion] of assertions) {
    const assertionPassed = assertion({ stdout, stderr, parsed });
    evidence.push(`${assertionPassed ? 'PASS' : 'FAIL'} ${label}`);
    passed &&= assertionPassed;
  }
  evidence.forEach((line) => console.log(line));
  steps.push({ id, passed, evidence });
}

function runProbe(id, script, expectedExit, assertions) {
  console.log(`\n${'-'.repeat(110)}\nSTEP ${id}`);
  console.log(`Process invocation: ${TSX} ${script}`);
  const result = spawnSync(TSX, [script], { cwd: ROOT, encoding: 'utf8' });
  const stdout = result.stdout ?? ''; const stderr = result.stderr ?? '';
  const exit = typeof result.status === 'number' ? result.status : 1;
  const parsed = parseJson(stdout) ?? parseJson(stderr);
  console.log(`--- STDOUT ---\n${stdout.trim() || '(empty)'}\n--- STDERR ---\n${stderr.trim() || '(empty)'}\n--- EXIT ---\n${exit}`);
  let passed = exit === expectedExit;
  const evidence = [`${passed ? 'PASS' : 'FAIL'} exit ${exit} (expected ${expectedExit})`];
  for (const [label, assertion] of assertions) { const assertionPassed = assertion({ stdout, stderr, parsed }); evidence.push(`${assertionPassed ? 'PASS' : 'FAIL'} ${label}`); passed &&= assertionPassed; }
  evidence.forEach((line) => console.log(line)); steps.push({ id, passed, evidence });
}

console.log(`${'='.repeat(110)}\nCommand Introspection Audit\n${'='.repeat(110)}`);
console.log(`Repository: ${ROOT}\nMode: ${STRICT ? 'strict' : 'report'}`);
for (const [name, required] of Object.entries(invariants)) console.log(`- ${name}: requires ${required.join(', ')}`);

run('H1', ['command', 'list', '--help'], 0, [['identifies command list', ({ stdout }) => stdout.includes('vector command list')], ['documents prefix filter', ({ stdout }) => stdout.includes('--prefix')]]);
run('H2', ['command', 'schema', '--help'], 0, [['identifies command schema', ({ stdout }) => stdout.includes('vector command schema <name>')], ['documents command name', ({ stdout }) => stdout.includes('Registered command name')]]);
run('H3', ['command', 'module', 'list', '--help'], 0, [['identifies command module list', ({ stdout }) => stdout.includes('vector command module list')]]);
run('B1', ['command', 'list', '--prefix', 'schema', '--json'], 0, [['returns sorted schema command names', ({ parsed }) => Array.isArray(parsed?.commands) && parsed.total > 0 && parsed.commands.every((entry) => entry.name.startsWith('schema '))], ['includes schema validate', ({ parsed }) => parsed?.commands?.some((entry) => entry.name === 'schema validate')]]);
run('B2', ['command', 'schema', 'search', '--json'], 0, [['returns exact command metadata', ({ parsed }) => parsed?.name === 'search' && parsed.command === 'search <query>' && parsed.apiVersion === 1], ['returns the normalized input schema used by the runner', ({ parsed }) => parsed?.supportsCommandFile === true && parsed?.hasInputSchema === true && parsed?.inputSchema?.required?.includes('query') && parsed?.inputSchema?.properties?.mode?.type === 'string'], ['documents the generated schema and its fields', ({ parsed }) => typeof parsed?.inputSchema?.description === 'string' && parsed.inputSchema.description.length > 0 && typeof parsed?.inputSchema?.properties?.query?.description === 'string' && parsed.inputSchema.properties.query.description.length > 0 && typeof parsed?.inputSchema?.properties?.tagsAny?.items?.description === 'string' && parsed.inputSchema.properties.tagsAny.items.description.length > 0]]);
run('B3', ['command', 'module', 'list', '--json'], 0, [['lists capability records only', ({ parsed }) => Array.isArray(parsed?.modules) && parsed.total === parsed.modules.length && parsed.modules.every((entry) => typeof entry.name === 'string' && entry.apiVersion === 1 && entry.supportsCommandFile === true && entry.hasInputSchema === true && entry.source === 'builtin' && !('run' in entry) && !('parse' in entry))], ['reports normal runtime without installation claims', ({ parsed }) => parsed?.runtime?.state === 'active' && parsed.runtime.loadedDomainModuleCount === 0 && !('installations' in parsed) && parsed.modules.every((entry) => !('domainModule' in entry))], ['includes the introspection module itself', ({ parsed }) => parsed?.modules?.some((entry) => entry.name === 'command module list')]]);
runProbe('B4', DOMAIN_PROBE, 0, [['annotates a loaded domain command with stable identity', ({ parsed }) => parsed?.runtime?.loadedDomainModuleCount === 1 && parsed?.modules?.[0]?.domainModule?.moduleId === 'audit.probe' && parsed.modules[0].domainModule.moduleVersion === '1.2.3' && parsed.modules[0].domainModule.loadState === 'loaded'], ['omits paths and mutable display name from ownership DTO', ({ parsed }) => Boolean(parsed?.modules?.[0]?.domainModule) && !('sourceLocation' in parsed.modules[0].domainModule) && !JSON.stringify(parsed.modules[0].domainModule).includes('not an identity')]]);
run('N1', ['command', 'schema', 'not-a-real-command', '--json'], 1, [['maps unknown commands to COMMAND_NOT_FOUND', ({ parsed }) => parsed?.error === 'COMMAND_NOT_FOUND' && parsed?.details?.commandName === 'not-a-real-command']]);

// P4-06: legacy command surface remains unaffected by the new cross-namespace commands.
run('H4', ['add', '--help'], 0, [['identifies the unoptioned add command', ({ stdout }) => stdout.includes('vector add')], ['still requires a logical type', ({ stdout }) => stdout.includes('--type')]]);
run('H5', ['relate', '--help'], 0, [['identifies the unoptioned relate command', ({ stdout }) => stdout.includes('vector relate')], ['still documents category', ({ stdout }) => stdout.includes('--category')]]);
run('B5', ['namespace', 'list', '--json'], 0, [['still returns a namespace array', ({ parsed }) => Array.isArray(parsed?.namespaces)]]);

// P4-06: new namespace-qualified resolution and cross-namespace relationship commands.
const suffix = `${Date.now()}${process.pid}`;
const sourceNamespace = `cli-introspection-source-${suffix}`;
const targetNamespace = `cli-introspection-target-${suffix}`;
run('H6', ['resolve', '--help'], 0, [['identifies the resolve command', ({ stdout }) => stdout.includes('vector resolve <namespace> <logical-id>')]]);
run('H7', ['relationship', 'cross-namespace', 'create', '--help'], 0, [['identifies the cross-namespace create command', ({ stdout }) => stdout.includes('vector relationship cross-namespace create')], ['documents both qualified endpoints', ({ stdout }) => stdout.includes('--source-namespace') && stdout.includes('--target-namespace')]]);
run('T0a', ['namespace', 'create', sourceNamespace, '--json'], 0, [['creates the isolated source namespace', ({ parsed }) => parsed?.name === sourceNamespace]]);
run('T0b', ['namespace', 'create', targetNamespace, '--json'], 0, [['creates the isolated target namespace', ({ parsed }) => parsed?.name === targetNamespace]]);
run('T0c', ['add', '-n', sourceNamespace, '-t', 'note', '--content', 'source', '--logical-id', 'thing', '--json'], 0, [['creates the source record', ({ parsed }) => parsed?.logicalId === 'thing']]);
run('T0d', ['add', '-n', targetNamespace, '-t', 'note', '--content', 'target', '--logical-id', 'thing', '--json'], 0, [['creates the target record', ({ parsed }) => parsed?.logicalId === 'thing']]);
run('B6', ['resolve', sourceNamespace, 'thing', '--json'], 0, [['resolves the exact qualified record identity', ({ parsed }) => parsed?.namespace === sourceNamespace && parsed?.logicalId === 'thing' && parsed?.version === 1 && parsed?.logicalType === 'note']]);
run('B7', ['relationship', 'cross-namespace', 'create', '--predicate', 'dependsOn', '--category', 'logical', '--source-namespace', sourceNamespace, '--source-id', 'thing', '--target-namespace', targetNamespace, '--target-id', 'thing', '--dry-run', '--json'], 0, [['returns a no-write dry-run plan', ({ parsed }) => parsed?.dryRun === true && parsed?.plan?.kind === 'cross-namespace-relationship-assertion-create' && parsed?.plan?.writes?.[0]?.identity?.predicate === 'dependsOn']]);
run('N2', ['relationship', 'cross-namespace', 'create', '--predicate', 'dependsOn', '--category', 'logical', '--source-namespace', sourceNamespace, '--source-id', 'thing', '--target-namespace', targetNamespace, '--target-id', 'thing', '--json'], 1, [['fails closed with the stable rejection code', ({ parsed }) => parsed?.error === 'CROSS_NAMESPACE_ASSERTION_REJECTED' && parsed?.details?.reasonCode === 'CROSS_NAMESPACE_POLICY_DENIED']]);
run('T1', ['namespace', 'delete', sourceNamespace, '--force', '--json'], 0, [['removes the isolated source namespace', ({ parsed }) => parsed?.name === sourceNamespace && parsed?.deleted === true]]);
run('T2', ['namespace', 'delete', targetNamespace, '--force', '--json'], 0, [['removes the isolated target namespace', ({ parsed }) => parsed?.name === targetNamespace && parsed?.deleted === true]]);

console.log(`\n${'='.repeat(110)}\nAudit Summary\n${'='.repeat(110)}`);
let proven = true;
for (const step of steps) console.log(`${step.passed ? 'PASS' : 'FAIL'} ${step.id}: ${step.evidence.join(' | ')}`);
for (const [name, required] of Object.entries(invariants)) {
  const established = required.every((id) => steps.some((step) => step.id === id && step.passed));
  console.log(`${established ? 'PROVEN' : 'NOT PROVEN'} ${name}`);
  proven &&= established;
}
managedServer.stop();
if (STRICT && (!proven || steps.some((step) => !step.passed))) process.exit(1);