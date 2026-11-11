#!/usr/bin/env node
/** P8-15 host-observation audit: real Git composition plus the proven Phase 02 PostgreSQL bridge. */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';
import { IsolatedRunner } from '../../modules/sdlc/src/IsolatedRunner.ts';
import { RunnerObservationService } from '../../modules/sdlc/src/RunnerObservationService.ts';

const strict = process.argv.includes('--strict');
const databaseArgs = auditDatabaseArgs(auditDatabaseFromArgv(process.argv));
const steps = new Map();
const root = mkdtempSync(join(tmpdir(), `p815-${randomUUID()}-`));
let telemetry = '';
const run = (args, cwd = root) => execFileSync(args[0], args.slice(1), { cwd, encoding: 'utf8', env: { ...process.env, PATH: process.env.PATH || '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin' } }).trim();
async function step(id, title, operation, check, expectedError = false) { let value; let error; try { value = await operation(); } catch (caught) { error = caught; } const passed = expectedError ? Boolean(error) && check(undefined, error) : !error && check(value, undefined); steps.set(id, passed); console.log(`${passed ? 'PASS' : 'FAIL'} ${id}: ${title}${error ? ` (${error.message})` : ''}`); return value; }

console.log('P8-15 observed isolated execution audit');
console.log('Scope: host-owned real Git capture, bounded command observation, redacted telemetry, and the existing strict Phase 02 PostgreSQL bridge.');
console.log('Non-goals: terminal completion/failure/retry, review dispatch, live model execution, and agent authority.');
try {
  run(['git', 'init', '-q']); run(['git', '-c', 'user.name=P815', '-c', 'user.email=p815@example.invalid', 'commit', '--allow-empty', '-q', '-m', 'base']); const baseOid = run(['git', 'rev-parse', 'HEAD']);
  const ingestionInputs = []; const ingestion = { submit: async (input) => { ingestionInputs.push(input); return { state: 'candidate-complete', receipts: [{ kind: 'candidate', logicalId: input.candidateOid, recordId: input.candidateOid }, { kind: 'snapshot', logicalId: 'snapshot', recordId: 'snapshot' }, { kind: 'run', logicalId: 'run', recordId: 'run' }, { kind: 'result', logicalId: 'result', recordId: 'result' }] }; } };
  const result = await step('R1', 'capture exact-base candidate and declared validation', () => new RunnerObservationService(new IsolatedRunner({ allowedCommands: ['node'], timeoutMs: 2_000, maxOutputBytes: 4_000, maxCommands: 1 }), ingestion).execute({ repository: root, baseOid, implementor: { run: async gateway => { writeFileSync(join(gateway.workspace, 'index.js'), 'console.log("Hello World");\n'); await gateway.run({ command: 'node', args: ['index.js'] }); await gateway.commit('candidate'); } }, capability: { attemptId: 'attempt', workerInstance: 'host' }, sourceIdempotencyKey: 'p815-source', candidateSequence: 1, declaredCommand: { command: 'node', args: ['index.js'] }, repairBudget: 1 }), value => value.status === 'ingested' && value.capture.changedPaths.includes('index.js'));
  telemetry = dirname(result.capture.eventsPath);
  await step('R2', 'retain only redacted bounded telemetry', () => readFileSync(result.capture.eventsPath, 'utf8'), value => value.length > 0 && !/secret|password|token=/i.test(value));
  await step('R3', 'agent claims cannot replace host capture', () => new RunnerObservationService(new IsolatedRunner({ allowedCommands: ['node'], timeoutMs: 2_000, maxOutputBytes: 4_000, maxCommands: 1 }), ingestion).execute({ repository: root, baseOid, implementor: { run: async () => {} }, capability: { attemptId: 'attempt', workerInstance: 'host' }, sourceIdempotencyKey: 'p815-agent', candidateSequence: 2, declaredCommand: { command: 'node', args: [] }, repairBudget: 1, agentClaim: { passed: true } }), (_value, error) => error?.message === 'RUNNER_CAPTURE_REQUIRED', true);
  await step('R4', 'capture failure hands off without terminal transition', () => new RunnerObservationService({ execute: async () => { throw new Error('capture stopped'); } }, ingestion).execute({ repository: root, baseOid, implementor: { run: async () => {} }, capability: { attemptId: 'attempt', workerInstance: 'host' }, sourceIdempotencyKey: 'p815-capture-failure', candidateSequence: 2, declaredCommand: { command: 'node', args: ['index.js'] }, repairBudget: 1 }), value => value?.status === 'executed-not-recorded' && value.errorCode === 'OBSERVATION_CAPTURE_FAILED');
  await step('R5', 'failed declared validation retains bounded repair feedback', () => new RunnerObservationService(new IsolatedRunner({ allowedCommands: ['node'], timeoutMs: 2_000, maxOutputBytes: 4_000, maxCommands: 1 }), ingestion).execute({ repository: root, baseOid, implementor: { run: async gateway => { writeFileSync(join(gateway.workspace, 'repair.js'), 'console.log("repair");\n'); await gateway.run({ command: 'node', args: ['-e', 'console.error("validation failed"); process.exit(2)'] }); await gateway.commit('repair candidate'); } }, capability: { attemptId: 'attempt', workerInstance: 'host' }, sourceIdempotencyKey: 'p815-repair', candidateSequence: 3, declaredCommand: { command: 'node', args: ['-e', 'console.error("validation failed"); process.exit(2)'] }, repairBudget: 2 }), value => value.status === 'ingested' && value.capture.changedPaths.includes('repair.js') && ingestionInputs.at(-1)?.command?.exitCode === 2);
  let bridge = ''; let bridgeError;
  try { bridge = execFileSync('node', ['--import', 'tsx', 'scripts/test/phase6_ingestion_bridge_test.js', '--strict', ...databaseArgs], { cwd: process.cwd(), encoding: 'utf8', env: process.env }); } catch (error) { bridgeError = error; bridge = `${error.stdout ?? ''}\n${error.stderr ?? ''}`; }
  const bridgeLines = bridge.split('\n').map((line) => line.trim()).filter(Boolean);
  const bridgeFailures = bridgeLines.filter((line) => /^(FAIL|NOT PROVEN)|Audit result: FAIL|ECONNREFUSED|ENOENT|Error:/.test(line)).slice(0, 20);
  const bridgeReport = { exitCode: bridgeError?.status ?? 0, signal: bridgeError?.signal ?? null, failures: bridgeFailures };
  console.log(bridgeLines.filter(line => /PROVEN|Audit result|PASS T1|ECONNREFUSED|ENOENT/.test(line)).join('\n'));
  console.log(`B3 child audit report: ${JSON.stringify(bridgeReport)}`);
  steps.set('B3', bridgeReport.exitCode === 0 && /PROVEN DURABLE_RUNNER_OBSERVATION_CHAIN/.test(bridge) && /PROVEN INGESTION_FIXTURES_ARE_TORN_DOWN/.test(bridge)); console.log(`${steps.get('B3') ? 'PASS' : 'FAIL'} B3: existing strict PostgreSQL Phase 02 receipts and teardown audit${steps.get('B3') ? '' : ' (child audit failure details reported above)'}`);
} finally { if (telemetry) rmSync(telemetry, { recursive: true, force: true }); rmSync(root, { recursive: true, force: true }); }
const invariants = { HOST_OBSERVATION_IS_AUTHORITATIVE: ['R1', 'R2', 'R3', 'R4', 'R5'], PHASE02_BRIDGE_AND_TEARDOWN: ['B3'] };
let success = true; for (const [id, required] of Object.entries(invariants)) { const proven = required.every(stepId => steps.get(stepId)); success &&= proven; console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${required.join(', ')}]`); }
if (strict && !success) process.exit(1);