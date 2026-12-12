#!/usr/bin/env node
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
import { createIsolatedAuditDatabase } from './support/isolated_audit_database.mjs';
import { startManagedVectorServer } from './support/managed_vector_server.mjs';
// B0053 moved runtime assembly (persisted module verification, import and command composition)
// into the authoritative server. Each fixture therefore needs a fresh server started with that
// fixture's trust configuration, so this audit owns a separate prepared database instead of
// competing with the aggregate's server for the shared one.
const isolatedDatabase = await createIsolatedAuditDatabase(auditDatabaseFromArgv(process.argv), { label: 'module_runtime' });
const auditDatabase = isolatedDatabase.database;
const databaseArgs = isolatedDatabase.args;
/** Operator-visible envelope proof for currently executable module-runtime failures. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, cpSync, readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import pg from 'pg';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const tsx = join(root, 'node_modules', '.bin', 'tsx');
const cli = join(root, 'src', 'cli', 'main.ts');
const configProbe = join(root, 'scripts', 'test', 'support', 'module_config_probe.ts');
const sourceProbe = join(root, 'scripts', 'test', 'support', 'module_source_probe.ts');
const strict = process.argv.includes('--strict');
const invariants = {
  MODULE_UNAVAILABLE_ENVELOPE: { description: 'The actual CLI maps an unloaded requested module to MODULE_UNAVAILABLE with structured details.', requiredEvidence: ['N1'], evidence: [] },
  MODULE_TRUST_POLICY_DEFAULTS: { description: 'Resolved module configuration denies roots and packages by default while requiring integrity.', requiredEvidence: ['B1'], evidence: [] },
  MODULE_TRUST_POLICY_CONFIGURATION: { description: 'Configured trust roots and package/integrity policy are exposed deterministically to the future verifier.', requiredEvidence: ['B2'], evidence: [] },
  MODULE_TRUST_POLICY_REJECTS_MALFORMED_VALUES: { description: 'Malformed security configuration fails before any source loading can begin.', requiredEvidence: ['N2'], evidence: [] },
  MODULE_SOURCE_TRUSTED_ROOT: { description: 'The concrete verifier accepts a trusted module and rejects roots outside policy.', requiredEvidence: ['S1'], evidence: [] },
  MODULE_SOURCE_ESCAPE_REJECTION: { description: 'Traversal and symlink escapes are rejected before execution.', requiredEvidence: ['S2'], evidence: [] },
  MODULE_SOURCE_PACKAGE_POLICY: { description: 'Package lookup is denied by default and allowed only by policy.', requiredEvidence: ['S3'], evidence: [] },
  MODULE_SOURCE_INTEGRITY: { description: 'Calculated source integrity is checked before import.', requiredEvidence: ['S4'], evidence: [] },
  MODULE_SOURCE_ESM_MANIFEST: { description: 'Verified ESM modules import only with a valid vdbDomainModule manifest.', requiredEvidence: ['S5', 'S6'], evidence: [] },
  MODULE_PERSISTED_INSTALLATION_RELOAD: { description: 'A fresh CLI process verifies an active persisted installation before routing its command and never imports a bad digest.', requiredEvidence: ['B3', 'B3A', 'B4', 'N3', 'T1'], evidence: [] },
  MODULE_COMMAND_FILE_PARITY: { description: 'Command-file execution uses the assembled module runtime and preserves interactive integrity/conflict rejection behavior.', requiredEvidence: ['B5', 'N3A', 'N4A', 'T1', 'T2'], evidence: [] },
  MODULE_PERSISTED_INSTALLATION_CONFLICT: { description: 'A fresh CLI process rejects conflicting active persisted identities deterministically before import or governed routing.', requiredEvidence: ['C1', 'N4', 'T2'], evidence: [] },
  MODULE_EMERGENCY_COMMANDS: { description: 'A failed persisted module activation still permits exact core recovery commands while governed routing stays blocked and imports nothing.', requiredEvidence: ['E1', 'E2', 'E3', 'E4', 'N5', 'T2'], evidence: [] },
  MODULE_INSTALLATION_IS_ATOMIC: { description: 'An explicit trusted candidate installs and reinstalls through the actual CLI without partial durable state.', requiredEvidence: ['I1', 'I2', 'I3', 'I4'], evidence: [] },
  MODULE_SOURCE_REVISIONS_ARE_DURABLE: { description: 'A changed trusted candidate preserves both verified source identities while the active projection selects only the newest executable.', requiredEvidence: ['I4'], evidence: [] },
  MODULE_OPERATOR_DIAGNOSIS: { description: 'The operator-visible module diagnose output names both startup conflicts and persisted active modules unavailable to the recovery runtime, with repair actions.', requiredEvidence: ['E3'], evidence: [] },
  MODULE_COMMAND_FAMILY_SURFACES: { description: 'The module command family exposes its family and every nested command help surface, while each distinct operator command dispatches through the actual CLI.', requiredEvidence: ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'I1', 'J1', 'J2', 'J3', 'E3'], evidence: [] },
  MODULE_CONTRIBUTED_FAMILY_ROUTING: { description: 'A trusted non-SDLC module contributes a multiword command family that the actual CLI routes without a core family allow-list, while core-family collisions fail with a structured envelope.', requiredEvidence: ['B4', 'F1'], evidence: [] },
};
const results = new Map();
const serverEnvironment = { VDB_EMBEDDING_SUPERVISOR_ENABLED: 'false', VDB_AGENT_WORK_SUPERVISOR_ENABLED: 'false' };
let managedServer;
process.once('exit', () => managedServer?.stop());
process.once('SIGTERM', () => { managedServer?.stop(); process.exit(143); });
async function stopServer() { const server = managedServer; managedServer = undefined; server?.stop(); await server?.exited(); }
/** Start a fresh authoritative server for one fixture; on failure record the dependent step as failed. */
async function serverFor(stepId, cwd) {
  await stopServer();
  try {
    managedServer = await startManagedVectorServer({ cwd, database: auditDatabase, dedicated: true, captureOutput: true, env: serverEnvironment });
    return true;
  } catch (error) {
    console.log(`\n${stepId}: fresh authoritative server for ${cwd} did not start\n${error?.output || String(error)}`);
    results.set(stepId, { passed: false });
    return false;
  }
}
// `module install <id>` (bootstrap) and the emergency recovery set stay on the explicit local path;
// help and every other command are routed through the managed Vector HTTP server.
const emergencyCommands = new Set(['init', 'doctor', 'module list', 'module show', 'module validate', 'module diagnose']);
function localPrefix(args) {
  if (args.includes('--help')) return [];
  const words = args.filter((arg) => !arg.startsWith('-'));
  const local = (words[0] === 'module' && words[1] === 'install' && words[2] !== undefined) || emergencyCommands.has(words[0]) || emergencyCommands.has(words.slice(0, 2).join(' '));
  return local ? ['--local'] : [];
}
function parseLastJson(text) {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean).reverse();
  for (const line of lines) { const json = parseJson(line); if (json && typeof json === 'object' && 'error' in json) return json; }
  return parseJson(text);
}
/**
 * Under B0053 a fresh CLI process no longer assembles a module runtime: the authoritative server
 * does, once, at startup, for direct commands and command files alike. Steps that prove a fresh
 * runtime rejects a persisted module before import therefore start a fresh server for the fixture
 * and apply the step's unchanged checks to the server's startup failure envelope and exit code.
 */
async function runServerStartupStep(step) {
  await stopServer();
  let exit = 0; let captured = '';
  try {
    const server = await startManagedVectorServer({ cwd: step.cwd, database: auditDatabase, dedicated: true, captureOutput: true, env: serverEnvironment });
    captured = server.output(); server.stop(); await server.exited();
  } catch (error) {
    exit = error?.code === 'MANAGED_VECTOR_SERVER_EXITED' ? (error.exitCode ?? 1) : 1;
    captured = error?.output || String(error);
  }
  const output = parseLastJson(captured);
  const io = { stdout: captured, stderr: captured };
  const passed = exit === step.expectedExit && step.checks.every((check) => check.test(output, io));
  console.log(`\n${step.id}: ${step.title}\nPurpose: ${step.purpose}\nUser command: ${step.userCommand}\nProcess: ${tsx} ${join(root, 'src', 'server', 'main.ts')} (cwd ${step.cwd})\nExpected/actual exit: ${step.expectedExit}/${exit}\n--- SERVER OUTPUT ---\n${captured || '(empty)'}`);
  for (const check of step.checks) console.log(`${check.test(output, io) ? 'PASS' : 'FAIL'} ${check.label}`);
  results.set(step.id, { passed });
  if (passed) for (const id of step.proves) invariants[id].evidence.push(step.id);
}

function parseJson(value) { try { return JSON.parse(value); } catch { return undefined; } }
function runStep(step) {
  const invocation = step.invocation ?? [cli, ...localPrefix(step.args), ...step.args, ...databaseArgs];
  const result = spawnSync(tsx, invocation, { cwd: step.cwd ?? root, encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0', ...step.env } });
  const stdout = result.stdout || ''; const stderr = result.stderr || ''; const output = parseJson(stdout) ?? parseJson(stderr);
  const passed = result.status === step.expectedExit && step.checks.every((check) => check.test(output, { stdout, stderr }));
  console.log(`\n${step.id}: ${step.title}\nPurpose: ${step.purpose}\nUser command: ${step.userCommand ?? `vector ${step.args.join(' ')}`}\nProcess: ${tsx} ${invocation.join(' ')}\nExpected/actual exit: ${step.expectedExit}/${result.status ?? 1}\n--- STDOUT ---\n${stdout || '(empty)'}--- STDERR ---\n${stderr || '(empty)'}`);
  for (const check of step.checks) console.log(`${check.test(output, { stdout, stderr }) ? 'PASS' : 'FAIL'} ${check.label}`);
  results.set(step.id, { passed });
  if (passed) for (const id of step.proves) invariants[id].evidence.push(step.id);
}

console.log(`Module runtime audit\nRepository: ${root}\nMode: ${strict ? 'strict' : 'report'}\nScope: actual CLI module-family help and dispatch, MODULE_UNAVAILABLE envelope, candidate-backed transactional installation/reinstall, trust/source verification, persisted active-installation reload/conflict rejection, and core emergency recovery commands after module activation failure. Non-goals: command-file recovery, emergency full help, and module repair/upgrade.`);
const configFixture = mkdtempSync(join(tmpdir(), 'vector-module-config-audit-'));
writeFileSync(join(configFixture, '.vdbrc.json'), JSON.stringify({ modules: { trustedLocalRoots: ['./z-root', './a-root', './z-root'], allowPackageResolution: true, requiredIntegrity: false } }));
runStep({ id: 'B1', title: 'resolve secure default module policy', purpose: 'Policy evidence for MODULE_TRUST_POLICY_DEFAULTS.', invocation: [configProbe], userCommand: 'vector configuration module-policy (defaults)', proves: ['MODULE_TRUST_POLICY_DEFAULTS'], expectedExit: 0, checks: [
  { label: 'default denies local roots and packages but requires integrity', test: (json) => Array.isArray(json?.modules?.trustedLocalRoots) && json.modules.trustedLocalRoots.length === 0 && json.modules.allowPackageResolution === false && json.modules.requiredIntegrity === true },
] });
runStep({ id: 'B2', title: 'resolve configured module trust policy', purpose: 'Policy evidence for MODULE_TRUST_POLICY_CONFIGURATION.', invocation: [configProbe], userCommand: 'vector configuration module-policy (configured)', cwd: configFixture, proves: ['MODULE_TRUST_POLICY_CONFIGURATION'], expectedExit: 0, checks: [
  { label: 'roots are normalized, deduplicated, and sorted', test: (json) => JSON.stringify(json?.modules?.trustedLocalRoots) === JSON.stringify([join(configFixture, 'a-root'), join(configFixture, 'z-root')]) },
  { label: 'configured package and integrity policy is retained', test: (json) => json?.modules?.allowPackageResolution === true && json?.modules?.requiredIntegrity === false },
] });
runStep({ id: 'N2', title: 'reject malformed module policy boolean', purpose: 'Rejection evidence for MODULE_TRUST_POLICY_REJECTS_MALFORMED_VALUES.', invocation: [configProbe], userCommand: 'vector configuration module-policy with invalid integrity flag', env: { VDB_MODULE_REQUIRED_INTEGRITY: 'yes' }, proves: ['MODULE_TRUST_POLICY_REJECTS_MALFORMED_VALUES'], expectedExit: 1, checks: [
  { label: 'reports exact strict-boolean requirement', test: (_json, output) => output.stderr.includes('VDB_MODULE_REQUIRED_INTEGRITY must be exactly "true" or "false".') },
] });
for (const [id, label, field, invariant] of [
  ['S1', 'accept trusted root and reject outside roots', 'trustedRoot', 'MODULE_SOURCE_TRUSTED_ROOT'],
  ['S2', 'reject traversal and symlink escapes', 'symlinkAndTraversal', 'MODULE_SOURCE_ESCAPE_REJECTION'],
  ['S3', 'enforce package policy', 'packagePolicy', 'MODULE_SOURCE_PACKAGE_POLICY'],
  ['S4', 'verify source integrity before import', 'integrity', 'MODULE_SOURCE_INTEGRITY'],
  ['S5', 'import verified ESM manifest', 'esmImport', 'MODULE_SOURCE_ESM_MANIFEST'],
  ['S6', 'reject invalid ESM manifest', 'manifest', 'MODULE_SOURCE_ESM_MANIFEST'],
]) runStep({ id, title: label, purpose: `Concrete source-resolution evidence for ${invariant}.`, invocation: [sourceProbe], userCommand: `vector trusted-source audit ${id}`, proves: [invariant], expectedExit: 0, checks: [{ label, test: (json) => json?.[field] === true }] });
runStep({ id: 'N1', title: 'reject installation of an unloaded module', purpose: 'Envelope evidence for MODULE_UNAVAILABLE.', args: ['module', 'install', 'missing-audit-module', '--json'], expectedExit: 1, proves: ['MODULE_UNAVAILABLE_ENVELOPE'], checks: [
  { label: 'returns MODULE_UNAVAILABLE', test: (json) => json?.error === 'MODULE_UNAVAILABLE' },
  { label: 'preserves module ID and install operation', test: (json) => json?.details?.moduleId === 'missing-audit-module' && json?.details?.operation === 'install' },
] });
const helpServer = await serverFor('H1', root);
for (const [id, args, usage] of [
  ['H1', ['module', '--help'], 'vector module <subcommand>'],
  ['H2', ['module', 'list', '--help'], 'vector module list'],
  ['H3', ['module', 'show', '--help'], 'vector module show <moduleId>'],
  ['H4', ['module', 'install', '--help'], 'vector module install <module-id>'],
  ['H5', ['module', 'validate', '--help'], 'vector module validate <moduleId>'],
  ['H6', ['module', 'diagnose', '--help'], 'vector module diagnose'],
]) if (helpServer) runStep({ id, title: `render ${args.join(' ')} help`, purpose: 'Nested module command-family help evidence for MODULE_COMMAND_FAMILY_SURFACES.', args, proves: ['MODULE_COMMAND_FAMILY_SURFACES'], expectedExit: 0, checks: [{ label: `renders ${usage}`, test: (_json, output) => output.stdout.includes(usage) }] });
await stopServer();
const candidateFixture = mkdtempSync(join(tmpdir(), 'vector-candidate-install-audit-'));
const candidateSuffix = `${Date.now()}${process.pid}`; const candidateNamespace = `audit_candidate_${candidateSuffix}`; const candidateModuleId = 'audit-alpha'; const candidateDir = join(candidateFixture, candidateModuleId); const candidateEntrypoint = 'index.mjs';
// The core module ships with Vector and is found from its installation, so the fixture holds only the candidate module.
mkdirSync(candidateDir, { recursive: true });
mkdirSync(join(candidateDir, 'schemas', 'definitions'), { recursive: true });
writeFileSync(join(candidateDir, candidateEntrypoint), `export const vdbDomainModule = { apiVersion: 1, id: 'audit-alpha', version: '1.0.0', describe: 'Audit candidate module with no installable definitions.', commands: [], schemas: [], relationshipDefinitions: [] };\n`);
writeFileSync(join(candidateDir, 'module-catalog.json'), JSON.stringify({ formatVersion: 1, moduleId: 'audit-alpha', catalogVersion: '1.0.0', definitions: [] }));
const candidateDigest = integrity(candidateDir);
writeFileSync(join(candidateFixture, '.vdbrc.json'), JSON.stringify({ database: databaseConfig(), modules: { trustedLocalRoots: [candidateDir], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [{ moduleId: candidateModuleId, moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: candidateDir, entrypoint: candidateEntrypoint, sourceIntegrity: candidateDigest }] } }));
const candidatePool = new pg.Pool({ connectionString: databaseUrl() });
try {
  const migrate = spawnSync(tsx, [cli, '--local', 'storage', 'migrate', '--json', ...databaseArgs], { cwd: candidateFixture, encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0' } });
  await candidatePool.query('INSERT INTO namespaces (name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [candidateNamespace]);
  runStep({ id: 'I1', title: 'install explicit trusted candidate', purpose: 'Actual CLI installation transaction and module install dispatch proof.', args: ['module', 'install', candidateModuleId, '--namespace', candidateNamespace, '--json'], cwd: candidateFixture, proves: ['MODULE_INSTALLATION_IS_ATOMIC', 'MODULE_COMMAND_FAMILY_SURFACES'], expectedExit: 0, checks: [{ label: 'returns installed candidate provenance', test: (json) => json?.outcome === 'installed' && json?.installation?.moduleId === candidateModuleId && json?.installation?.sourceIntegrity === candidateDigest }] });
  runStep({ id: 'J1', title: 'list installed candidate through module family', purpose: 'Actual module list dispatch evidence for MODULE_COMMAND_FAMILY_SURFACES.', args: ['module', 'list', '--namespace', candidateNamespace, '--json'], cwd: candidateFixture, proves: ['MODULE_COMMAND_FAMILY_SURFACES'], expectedExit: 0, checks: [{ label: 'lists the persisted candidate installation', test: (json) => json?.runtime === 'active' && json?.modules?.some((module) => module?.installation?.moduleId === candidateModuleId && module?.installation?.namespace === candidateNamespace) }] });
  runStep({ id: 'J2', title: 'show installed candidate through module family', purpose: 'Actual module show dispatch evidence for MODULE_COMMAND_FAMILY_SURFACES.', args: ['module', 'show', candidateModuleId, '--namespace', candidateNamespace, '--json'], cwd: candidateFixture, proves: ['MODULE_COMMAND_FAMILY_SURFACES'], expectedExit: 0, checks: [{ label: 'returns the persisted candidate report', test: (json) => json?.moduleId === candidateModuleId && json?.namespace === candidateNamespace && json?.report?.installation?.moduleId === candidateModuleId }] });
  runStep({ id: 'J3', title: 'validate installed candidate through module family', purpose: 'Actual module validate dispatch evidence for MODULE_COMMAND_FAMILY_SURFACES.', args: ['module', 'validate', candidateModuleId, '--namespace', candidateNamespace, '--json'], cwd: candidateFixture, proves: ['MODULE_COMMAND_FAMILY_SURFACES'], expectedExit: 0, checks: [{ label: 'returns named lifecycle validation checks', test: (json) => json?.moduleId === candidateModuleId && json?.namespace === candidateNamespace && Array.isArray(json?.checks) && json.checks.some((check) => check.code === 'MODULE_INSTALLATION_PRESENT' && check.passed === true) }] });
  runStep({ id: 'I2', title: 'reinstall identical trusted candidate', purpose: 'Idempotent CLI reinstall proof for MODULE_INSTALLATION_IS_ATOMIC.', args: ['module', 'install', candidateModuleId, '--namespace', candidateNamespace, '--json'], cwd: candidateFixture, proves: ['MODULE_INSTALLATION_IS_ATOMIC'], expectedExit: 0, checks: [{ label: 'returns unchanged outcome', test: (json) => json?.outcome === 'unchanged' && json?.installation?.moduleId === candidateModuleId }] });
  const firstRows = await candidatePool.query('SELECT module_id, source_integrity, status, installation_fingerprint FROM installed_modules WHERE namespace = $1 AND module_id = $2', [candidateNamespace, candidateModuleId]);
  const atomic = migrate.status === 0 && firstRows.rowCount === 1 && firstRows.rows[0]?.source_integrity === candidateDigest && firstRows.rows[0]?.status === 'active' && typeof firstRows.rows[0]?.installation_fingerprint === 'string'; results.set('I3', { passed: atomic }); if (atomic) invariants.MODULE_INSTALLATION_IS_ATOMIC.evidence.push('I3'); console.log(`\nI3: inspect candidate installation projection\nPASS ${atomic} one active durable installation with verified integrity and desired-state fingerprint`);
  writeFileSync(join(candidateDir, candidateEntrypoint), `${readFileSync(join(candidateDir, candidateEntrypoint), 'utf8')}\n// verified changed source\n`);
  const changedCandidateDigest = integrity(candidateDir);
  writeFileSync(join(candidateFixture, '.vdbrc.json'), JSON.stringify({ database: databaseConfig(), modules: { trustedLocalRoots: [candidateDir], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [{ moduleId: candidateModuleId, moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: candidateDir, entrypoint: candidateEntrypoint, sourceIntegrity: changedCandidateDigest }] } }));
  runStep({ id: 'I4', title: 'upgrade changed trusted candidate source', purpose: 'Changed-source handling proof for MODULE_INSTALLATION_IS_ATOMIC and MODULE_SOURCE_REVISIONS_ARE_DURABLE.', args: ['module', 'install', candidateModuleId, '--namespace', candidateNamespace, '--json'], cwd: candidateFixture, proves: ['MODULE_INSTALLATION_IS_ATOMIC', 'MODULE_SOURCE_REVISIONS_ARE_DURABLE'], expectedExit: 0, checks: [{ label: 'returns upgraded outcome with changed verified integrity', test: (json) => json?.outcome === 'upgraded' && json?.installation?.sourceIntegrity === changedCandidateDigest }] });
  const changedRows = await candidatePool.query('SELECT source_integrity, status, installation_fingerprint FROM installed_modules WHERE namespace = $1 AND module_id = $2', [candidateNamespace, candidateModuleId]);
  const revisions = await candidatePool.query('SELECT revision, source_integrity FROM module_source_revisions WHERE namespace = $1 AND module_id = $2 ORDER BY revision', [candidateNamespace, candidateModuleId]);
  const changed = changedRows.rowCount === 1 && changedRows.rows[0]?.source_integrity === changedCandidateDigest && changedRows.rows[0]?.status === 'active' && changedRows.rows[0]?.installation_fingerprint !== firstRows.rows[0]?.installation_fingerprint && JSON.stringify(revisions.rows.map((row) => row.source_integrity)) === JSON.stringify([candidateDigest, changedCandidateDigest]); console.log(`PASS ${changed} current projection selects the changed verified executable while immutable source revisions retain both digests`); if (!changed) { results.set('I4', { passed: false }); for (const invariant of [invariants.MODULE_INSTALLATION_IS_ATOMIC, invariants.MODULE_SOURCE_REVISIONS_ARE_DURABLE]) invariant.evidence = invariant.evidence.filter((id) => id !== 'I4'); }
} catch (error) { console.error(`Candidate installation setup failure: ${error instanceof Error ? error.stack : String(error)}`); results.set('I1', { passed: false }); results.set('I2', { passed: false }); results.set('I3', { passed: false }); }
finally { await candidatePool.query('DELETE FROM namespaces WHERE name = $1', [candidateNamespace]).catch(() => undefined); await candidatePool.end(); rmSync(candidateFixture, { recursive: true, force: true }); }
const runtimeFixture = mkdtempSync(join(tmpdir(), 'vector-persisted-runtime-audit-'));
const suffix = `${Date.now()}${process.pid}`; const namespace = `audit_runtime_${suffix}`; const moduleId = `audit-runtime-${suffix}`; const moduleDir = join(runtimeFixture, 'module'); const entrypoint = 'index.mjs'; const sentinel = join(runtimeFixture, 'imported.txt');
const commandName = 'delivery status';
writeFileSync(join(runtimeFixture, '.vdbrc.json'), JSON.stringify({ database: databaseConfig(), modules: { trustedLocalRoots: [moduleDir], allowPackageResolution: false, requiredIntegrity: true } }));
await import('node:fs/promises').then(({ mkdir }) => mkdir(moduleDir));
writeFileSync(join(moduleDir, entrypoint), `import { writeFileSync } from 'node:fs';
writeFileSync(${JSON.stringify(sentinel)}, 'imported');
export const vdbDomainModule = {
  apiVersion: 1,
  id: ${JSON.stringify(moduleId)},
  version: '1.0.0',
  describe: 'audit module',
  commands: [{ apiVersion: 1, name: ${JSON.stringify(commandName)}, command: ${JSON.stringify(commandName)}, describe: 'non-SDLC delivery command', supportsCommandFile: true, inputSchema: { type: 'object' }, builder: y => y, parse: () => ({}), run: async () => ({ reloaded: true, moduleId: ${JSON.stringify(moduleId)} }) }],
  schemas: [],
  relationshipDefinitions: []
};
`);
const pool = new pg.Pool({ connectionString: databaseUrl() }); let durableSetup = false;
try {
  await pool.query('CREATE EXTENSION IF NOT EXISTS vector'); await pool.query('CREATE EXTENSION IF NOT EXISTS age');
  // Execute the real CLI once to run its ordered migrations before writing the projection.
  const migrate = spawnSync(tsx, [cli, '--local', 'storage', 'migrate', '--json', ...databaseArgs], { cwd: runtimeFixture, encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0' } });
  const digest = integrity(moduleDir); await pool.query('INSERT INTO namespaces (name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [namespace]);
  await pool.query(`INSERT INTO installed_modules (namespace,module_id,installation_logical_id,module_version,source_kind,source_location,canonical_source_location,entrypoint,source_integrity,api_version,status,installed_at,installed_by,updated_at) VALUES ($1,$2,$3,'1.0.0','local-path',$4,$4,$5,$6,1,'active',NOW(),'audit',NOW()) ON CONFLICT (namespace,module_id) DO UPDATE SET source_integrity=EXCLUDED.source_integrity,status='active'`, [namespace, moduleId, `module_installation_${suffix}`, moduleDir, entrypoint, digest]); durableSetup = migrate.status === 0;
  results.set('B3', { passed: durableSetup }); if (durableSetup) invariants.MODULE_PERSISTED_INSTALLATION_RELOAD.evidence.push('B3'); console.log(`\nB3: persist active module installation\nPASS ${durableSetup} migrations, namespace, projection row, and integrity fixture prepared`);
  const projectionCatalog = await pool.query(`SELECT count(*)::int AS count FROM pg_constraint WHERE conname IN ('chk_installed_modules_module_id', 'fk_active_relationship_definitions_record', 'chk_relationships_resolved_provenance')`);
  const provenanceColumns = await pool.query(`SELECT count(*)::int AS count FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'relationships' AND column_name IN ('from_logical_id', 'to_logical_id', 'from_record_id', 'to_record_id', 'definition_logical_id', 'definition_record_id', 'definition_source', 'module_id', 'endpoint_resolution')`);
  const catalogReady = durableSetup && projectionCatalog.rows[0]?.count === 3 && provenanceColumns.rows[0]?.count === 9;
  results.set('B3A', { passed: catalogReady }); if (catalogReady) invariants.MODULE_PERSISTED_INSTALLATION_RELOAD.evidence.push('B3A'); console.log(`\nB3A: inspect persisted projection migration catalog\nPASS ${catalogReady} hardening constraints and all relationship provenance columns are present`);
  if (await serverFor('B4', runtimeFixture)) runStep({ id: 'B4', title: 'route trusted non-SDLC contributed command family', purpose: 'Fresh-process proof for MODULE_PERSISTED_INSTALLATION_RELOAD and MODULE_CONTRIBUTED_FAMILY_ROUTING.', args: [commandName.split(' ')[0], commandName.split(' ')[1], '--json'], cwd: runtimeFixture, proves: ['MODULE_PERSISTED_INSTALLATION_RELOAD', 'MODULE_CONTRIBUTED_FAMILY_ROUTING'], expectedExit: 0, checks: [{ label: 'returns module command JSON after startup reload', test: (json) => json?.reloaded === true && json?.moduleId === moduleId }, { label: 'module import sentinel exists', test: () => existsSync(sentinel) }] });
  rmSync(sentinel, { force: true }); const commandFile = join(runtimeFixture, 'commands.json'); writeFileSync(commandFile, JSON.stringify({ command: commandName, args: {} }));
  if (await serverFor('B5', runtimeFixture)) runStep({ id: 'B5', title: 'reload the same persisted module through a command file', purpose: 'Positive shared-registry proof for MODULE_COMMAND_FILE_PARITY.', args: ['--command-file', commandFile, '--json'], cwd: runtimeFixture, proves: ['MODULE_COMMAND_FILE_PARITY'], expectedExit: 0, checks: [{ label: 'returns the exact module command result from command-file execution', test: (json) => json?.action === 'command-file' && json?.results?.[0]?.command === commandName && json?.results?.[0]?.result?.moduleId === moduleId }, { label: 'module import sentinel proves startup runtime was loaded', test: () => existsSync(sentinel) }] });
  rmSync(sentinel, { force: true }); await pool.query('UPDATE installed_modules SET source_integrity=$1 WHERE namespace=$2 AND module_id=$3', ['sha256:wrong', namespace, moduleId]);
  await runServerStartupStep({ id: 'N3', title: 'reject wrong persisted integrity before import', purpose: 'Negative import control for MODULE_PERSISTED_INSTALLATION_RELOAD.', userCommand: `vector server start (fresh runtime that would route: vector ${commandName} --json)`, cwd: runtimeFixture, proves: ['MODULE_PERSISTED_INSTALLATION_RELOAD'], expectedExit: 1, checks: [{ label: 'returns MODULE_INTEGRITY_INVALID', test: (json) => json?.error === 'MODULE_INTEGRITY_INVALID' }, { label: 'bad source was not imported', test: () => !existsSync(sentinel) }] });
  await runServerStartupStep({ id: 'N3A', title: 'reject wrong persisted integrity before command-file routing', purpose: 'Negative command-file parity proof for MODULE_COMMAND_FILE_PARITY.', userCommand: `vector server start (fresh runtime that would execute: vector --command-file ${commandFile} --json)`, cwd: runtimeFixture, proves: ['MODULE_COMMAND_FILE_PARITY'], expectedExit: 1, checks: [{ label: 'returns the same MODULE_INTEGRITY_INVALID envelope', test: (json) => json?.error === 'MODULE_INTEGRITY_INVALID' && json?.details?.moduleId === moduleId }, { label: 'bad source was not imported or routed', test: () => !existsSync(sentinel) }] });
} catch (error) { console.error(`B3 setup failure: ${error instanceof Error ? error.stack : String(error)}`); results.set('B3', { passed: false }); results.set('B3A', { passed: false }); results.set('B4', { passed: false }); results.set('N3', { passed: false }); }
finally { await stopServer(); let tornDown = false; try { await pool.query('DELETE FROM namespaces WHERE name=$1', [namespace]); tornDown = (await pool.query('SELECT name FROM namespaces WHERE name=$1', [namespace])).rowCount === 0; } catch (error) { console.error(`T1 teardown failure: ${String(error)}`); } await pool.end(); rmSync(runtimeFixture, { recursive: true, force: true }); results.set('T1', { passed: tornDown }); if (tornDown) invariants.MODULE_PERSISTED_INSTALLATION_RELOAD.evidence.push('T1'); console.log(`\nT1: teardown runtime fixture\nPASS ${tornDown} namespace projection absence confirmed`); }
const familyCollisionFixture = mkdtempSync(join(tmpdir(), 'vector-family-collision-audit-'));
const familyCollisionSuffix = `${Date.now()}${process.pid}`; const familyCollisionNamespace = `audit_family_collision_${familyCollisionSuffix}`; const familyCollisionModuleId = `audit-family-collision-${familyCollisionSuffix}`; const familyCollisionDir = join(familyCollisionFixture, 'module'); const familyCollisionEntrypoint = 'index.mjs';
writeFileSync(join(familyCollisionFixture, '.vdbrc.json'), JSON.stringify({ database: databaseConfig(), modules: { trustedLocalRoots: [familyCollisionDir], allowPackageResolution: false, requiredIntegrity: true } }));
await import('node:fs/promises').then(({ mkdir }) => mkdir(familyCollisionDir));
writeFileSync(join(familyCollisionDir, familyCollisionEntrypoint), `export const vdbDomainModule = { apiVersion: 1, id: ${JSON.stringify(familyCollisionModuleId)}, version: '1.0.0', describe: 'family collision audit module', commands: [{ apiVersion: 1, name: 'module shadow', command: 'module shadow', describe: 'must collide', supportsCommandFile: false, builder: y => y, parse: () => ({}), run: async () => ({ shouldNotRun: true }) }], schemas: [], relationshipDefinitions: [] };\n`);
const familyCollisionPool = new pg.Pool({ connectionString: databaseUrl() });
try {
  const migrate = spawnSync(tsx, [cli, '--local', 'storage', 'migrate', '--json', ...databaseArgs], { cwd: familyCollisionFixture, encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0' } }); const digest = integrity(familyCollisionDir);
  await familyCollisionPool.query('INSERT INTO namespaces (name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [familyCollisionNamespace]);
  await familyCollisionPool.query(`INSERT INTO installed_modules (namespace,module_id,installation_logical_id,module_version,source_kind,source_location,canonical_source_location,entrypoint,source_integrity,api_version,status,installed_at,installed_by,updated_at) VALUES ($1,$2,$3,'1.0.0','local-path',$4,$4,$5,$6,1,'active',NOW(),'audit',NOW())`, [familyCollisionNamespace, familyCollisionModuleId, `module_installation_${familyCollisionSuffix}`, familyCollisionDir, familyCollisionEntrypoint, digest]);
  await runServerStartupStep({ id: 'F1', title: 'reject trusted module collision with a core command family', purpose: 'Fresh-process collision envelope proof for generic module-family contribution routing.', userCommand: 'vector server start (fresh runtime that would route: vector unrelated-command --json)', cwd: familyCollisionFixture, proves: ['MODULE_CONTRIBUTED_FAMILY_ROUTING'], expectedExit: 1, checks: [{ label: 'returns structured core-family collision for module', test: (json) => migrate.status === 0 && json?.error === 'REGISTRY_COLLISION' && json?.details?.kind === 'core-family' && json?.details?.key === 'module' && json?.details?.candidate?.moduleId === familyCollisionModuleId }] });
} catch (error) { console.error(`F1 setup failure: ${error instanceof Error ? error.stack : String(error)}`); results.set('F1', { passed: false }); }
finally { await familyCollisionPool.query('DELETE FROM namespaces WHERE name=$1', [familyCollisionNamespace]).catch(() => undefined); await familyCollisionPool.end(); rmSync(familyCollisionFixture, { recursive: true, force: true }); }
const conflictFixture = mkdtempSync(join(tmpdir(), 'vector-persisted-conflict-audit-'));
const conflictSuffix = `${Date.now()}${process.pid}`; const conflictModuleId = `audit-conflict-${conflictSuffix}`; const conflictCommand = `audit-conflict-command-${conflictSuffix}`; const conflictModuleDir = join(conflictFixture, 'module'); const conflictEntrypoint = 'index.mjs'; const conflictSentinel = join(conflictFixture, 'imported.txt');
const namespaceAlpha = `audit_conflict_alpha_${conflictSuffix}`; const namespaceZeta = `audit_conflict_zeta_${conflictSuffix}`;
writeFileSync(join(conflictFixture, '.vdbrc.json'), JSON.stringify({ database: databaseConfig(), modules: { trustedLocalRoots: [conflictModuleDir], allowPackageResolution: false, requiredIntegrity: true } }));
await import('node:fs/promises').then(({ mkdir }) => mkdir(conflictModuleDir));
writeFileSync(join(conflictModuleDir, conflictEntrypoint), `import { writeFileSync } from 'node:fs';\nwriteFileSync(${JSON.stringify(conflictSentinel)}, 'imported');\nexport const vdbDomainModule = { apiVersion: 1, id: ${JSON.stringify(conflictModuleId)}, version: '1.0.0', describe: 'conflict audit module', commands: [{ apiVersion: 1, name: ${JSON.stringify(conflictCommand)}, command: ${JSON.stringify(conflictCommand)}, describe: 'must not route', supportsCommandFile: false, builder: y => y, parse: () => ({}), run: async () => ({ shouldNotRun: true }) }], schemas: [], relationshipDefinitions: [] };\n`);
const conflictPool = new pg.Pool({ connectionString: databaseUrl() }); let conflictSetup = false;
try {
  const migrate = spawnSync(tsx, [cli, '--local', 'storage', 'migrate', '--json', ...databaseArgs], { cwd: conflictFixture, encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0' } }); const digest = integrity(conflictModuleDir);
  await conflictPool.query('INSERT INTO namespaces (name) VALUES ($1), ($2) ON CONFLICT (name) DO NOTHING', [namespaceAlpha, namespaceZeta]);
  // Deliberately insert zeta first: the required envelope must still sort alpha before zeta.
  await conflictPool.query(`INSERT INTO installed_modules (namespace,module_id,installation_logical_id,module_version,source_kind,source_location,canonical_source_location,entrypoint,source_integrity,api_version,status,installed_at,installed_by,updated_at) VALUES ($1,$2,$3,$4,'local-path',$5,$5,$6,$7,1,'active',NOW(),'audit',NOW()),($8,$2,$9,$10,'local-path',$5,$5,$6,$7,1,'active',NOW(),'audit',NOW())`, [namespaceZeta, conflictModuleId, `module_installation_zeta_${conflictSuffix}`, '1.0.0', conflictModuleDir, conflictEntrypoint, digest, namespaceAlpha, `module_installation_alpha_${conflictSuffix}`, '2.0.0']);
  conflictSetup = migrate.status === 0; results.set('C1', { passed: conflictSetup }); if (conflictSetup) invariants.MODULE_PERSISTED_INSTALLATION_CONFLICT.evidence.push('C1'); console.log(`\nC1: persist reverse-order incompatible active identities\nPASS ${conflictSetup} two active namespace rows prepared`);
  await runServerStartupStep({ id: 'N4', title: 'reject persisted module conflict before import or routing', purpose: 'Fresh-process deterministic-envelope proof for MODULE_PERSISTED_INSTALLATION_CONFLICT.', userCommand: `vector server start (fresh runtime that would route: vector ${conflictCommand} --json)`, cwd: conflictFixture, proves: ['MODULE_PERSISTED_INSTALLATION_CONFLICT'], expectedExit: 1, checks: [
    { label: 'returns MODULE_CONFLICT for the exact module', test: (json) => json?.error === 'MODULE_CONFLICT' && json?.details?.moduleId === conflictModuleId },
    { label: 'sorts all identities by namespace despite reverse insertion', test: (json) => JSON.stringify(json?.details?.identities?.map((identity) => identity.namespace)) === JSON.stringify([namespaceAlpha, namespaceZeta]) },
    { label: 'reports the stable moduleVersion field difference', test: (json) => JSON.stringify(json?.details?.conflictingFields) === JSON.stringify(['moduleVersion']) },
    { label: 'includes actionable aligned-installation repair guidance', test: (json) => typeof json?.details?.repairHint === 'string' && json.details.repairHint.includes('Align every active installation') },
    { label: 'does not import a load-order winner or route the governed command', test: (json) => !existsSync(conflictSentinel) && json?.shouldNotRun === undefined },
  ] });
  const conflictCommandFile = join(conflictFixture, 'commands.json'); writeFileSync(conflictCommandFile, JSON.stringify({ command: conflictCommand, args: {} }));
  await runServerStartupStep({ id: 'N4A', title: 'reject persisted module conflict before command-file routing', purpose: 'Conflict command-file parity proof for MODULE_COMMAND_FILE_PARITY.', userCommand: `vector server start (fresh runtime that would execute: vector --command-file ${conflictCommandFile} --json)`, cwd: conflictFixture, proves: ['MODULE_COMMAND_FILE_PARITY'], expectedExit: 1, checks: [
    { label: 'preserves deterministic MODULE_CONFLICT details', test: (json) => json?.error === 'MODULE_CONFLICT' && json?.details?.moduleId === conflictModuleId && JSON.stringify(json?.details?.identities?.map((identity) => identity.namespace)) === JSON.stringify([namespaceAlpha, namespaceZeta]) },
    { label: 'does not import or route the conflicting module command', test: (json) => !existsSync(conflictSentinel) && json?.shouldNotRun === undefined },
  ] });
  runStep({ id: 'E1', title: 'run doctor after failed module activation', purpose: 'Recovery availability proof for MODULE_EMERGENCY_COMMANDS.', args: ['doctor', '--json'], cwd: conflictFixture, proves: ['MODULE_EMERGENCY_COMMANDS'], expectedExit: 0, checks: [
    { label: 'retains a module-runtime error check with conflict envelope', test: (json) => json?.ok === false && json?.checks?.moduleRuntime?.status === 'error' && json?.checks?.moduleRuntime?.details?.error?.code === 'MODULE_CONFLICT' },
    { label: 'does not import the conflicting module', test: () => !existsSync(conflictSentinel) },
  ] });
  runStep({ id: 'E2', title: 'list installations after failed module activation', purpose: 'Persisted recovery visibility proof for MODULE_EMERGENCY_COMMANDS.', args: ['module', 'list', '--json'], cwd: conflictFixture, proves: ['MODULE_EMERGENCY_COMMANDS'], expectedExit: 0, checks: [
    { label: 'reports failed runtime and namespace-sorted persisted identities', test: (json) => json?.runtime === 'startup-failed' && json?.startupFailure?.code === 'MODULE_CONFLICT' && JSON.stringify(json?.modules?.map((module) => module.installation?.namespace)) === JSON.stringify([namespaceAlpha, namespaceZeta]) },
    { label: 'does not import the conflicting module', test: () => !existsSync(conflictSentinel) },
  ] });
  runStep({ id: 'E3', title: 'diagnose failed module activation and unavailable installations', purpose: 'Actionable operator diagnostic and module diagnose dispatch proof.', args: ['module', 'diagnose', '--json'], cwd: conflictFixture, proves: ['MODULE_EMERGENCY_COMMANDS', 'MODULE_OPERATOR_DIAGNOSIS', 'MODULE_COMMAND_FAMILY_SURFACES'], expectedExit: 0, checks: [
    { label: 'exposes sorted MODULE_CONFLICT startup diagnostic and repair hint', test: (json) => json?.runtime === 'startup-failed' && json?.diagnostics?.some((diagnostic) => diagnostic.code === 'MODULE_CONFLICT' && diagnostic.details?.error?.details?.repairHint?.includes('Align every active installation')) },
    { label: 'names each active persisted installation unavailable to the recovery runtime with a repair hint', test: (json) => json?.diagnostics?.filter((diagnostic) => diagnostic.code === 'MODULE_UNAVAILABLE' && diagnostic.details?.repairHint?.includes('Verify the persisted source')).length === 2 },
    { label: 'does not import the conflicting module', test: () => !existsSync(conflictSentinel) },
  ] });
  runStep({ id: 'E4', title: 'run init dry-run after failed module activation', purpose: 'Core initialization recovery availability proof for MODULE_EMERGENCY_COMMANDS.', args: ['init', '--dry-run', '--json'], cwd: conflictFixture, proves: ['MODULE_EMERGENCY_COMMANDS'], expectedExit: 0, checks: [
    { label: 'returns init dry-run result without activating a module', test: (json) => json?.dryRun === true && json?.database === databaseConfig().database },
    { label: 'does not import the conflicting module', test: () => !existsSync(conflictSentinel) },
  ] });
  await runServerStartupStep({ id: 'N5', title: 'keep governed command fail-closed after failed activation', purpose: 'Negative routing proof for MODULE_EMERGENCY_COMMANDS.', userCommand: `vector server start (fresh runtime that would route: vector ${conflictCommand} --json)`, cwd: conflictFixture, proves: ['MODULE_EMERGENCY_COMMANDS'], expectedExit: 1, checks: [
    { label: 'preserves original MODULE_CONFLICT instead of partial dispatch', test: (json) => json?.error === 'MODULE_CONFLICT' && json?.details?.moduleId === conflictModuleId },
    { label: 'does not import or route the governed command', test: (json) => !existsSync(conflictSentinel) && json?.shouldNotRun === undefined },
  ] });
} catch (error) { console.error(`C1 setup failure: ${error instanceof Error ? error.stack : String(error)}`); results.set('C1', { passed: false }); results.set('N4', { passed: false }); }
finally { let tornDown = false; try { await conflictPool.query('DELETE FROM namespaces WHERE name IN ($1,$2)', [namespaceAlpha, namespaceZeta]); tornDown = (await conflictPool.query('SELECT name FROM namespaces WHERE name IN ($1,$2)', [namespaceAlpha, namespaceZeta])).rowCount === 0; } catch (error) { console.error(`T2 teardown failure: ${String(error)}`); } await conflictPool.end(); rmSync(conflictFixture, { recursive: true, force: true }); results.set('T2', { passed: tornDown }); if (tornDown) invariants.MODULE_PERSISTED_INSTALLATION_CONFLICT.evidence.push('T2'); console.log(`\nT2: teardown conflict fixture\nPASS ${tornDown} both namespace projections absent`); }
let success = true;
for (const [id, invariant] of Object.entries(invariants)) { const proven = invariant.requiredEvidence.every((step) => results.get(step)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.evidence.join(', ')}]`); success &&= proven; }
process.exitCode = strict && !success ? 1 : 0;
rmSync(configFixture, { recursive: true, force: true });
await stopServer();
await isolatedDatabase.drop().catch((error) => { console.error(`Isolated database teardown failure: ${error instanceof Error ? error.message : String(error)}`); });

function databaseConfig() { return { host: auditDatabase.host, port: Number(auditDatabase.port), database: auditDatabase.database, user: auditDatabase.user, password: auditDatabase.password, ssl: auditDatabase.ssl }; }
function databaseUrl() { const d = databaseConfig(); return `postgresql://${d.user}:${d.password}@${d.host}:${d.port}/${d.database}${d.ssl ? '?sslmode=require' : ''}`; }
function integrity(directory) { const files = []; const visit = (dir, prefix = '') => { for (const name of readdirSync(dir).sort()) { const path = join(dir, name); const relative = prefix ? `${prefix}/${name}` : name; if (statSync(path).isDirectory()) visit(path, relative); else files.push([relative, path]); } }; visit(directory); const hash = createHash('sha256'); for (const [name, path] of files) { const data = readFileSync(path); hash.update(`${Buffer.byteLength(name)}:${name}:${data.byteLength}:`); hash.update(data); } return `sha256:${hash.digest('hex')}`; }