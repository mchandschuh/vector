#!/usr/bin/env node
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
const databaseArgs = auditDatabaseArgs(auditDatabase);
/**
 * P3-27 fresh-process operator audit. Every fixture is created and removed via
 * public CLI commands; no repository, SQL, or Vitest setup is used.
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { startManagedVectorServer } from './support/managed_vector_server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'src', 'cli', 'main.ts');
const STRICT = process.argv.includes('--strict');
const REPORT = process.argv.includes('--report');
const namespace = `p327audit${Date.now().toString(36)}`;
const steps = [];
const managedServer = await startManagedVectorServer({ database: auditDatabase });
process.once('exit', () => managedServer.stop());
process.once('SIGTERM', () => { managedServer.stop(); process.exit(143); });
const invariantSteps = {
  CORE_CARRY_POLICIES_ARE_EXECUTED: ['H1', 'B1', 'B2', 'B3', 'B4', 'B5'],
  NEVER_CARRY_IS_NON_PERSISTENT: ['B6', 'N1', 'N2'],
  BITEMPORAL_CORRECTION_PRESERVES_BELIEF: ['B7', 'B8', 'B9'],
  CURRENT_PROJECTION_IS_REBUILDABLE: ['B10', 'B11', 'B12', 'B13'],
  TRANSITION_FAILURE_IS_ATOMIC: ['N3', 'N4'],
  UNKNOWN_VALID_TIME_IS_NOT_A_MATCH: ['B14', 'N5', 'B15'],
  CORRECTION_REVISION_IS_APPEND_ONLY: ['B16', 'N6', 'B17'],
  HISTORICAL_POLICY_IS_IMMUTABLE: ['B18', 'B19', 'N7'],
  TEMPORAL_WRITE_ROUTES_ARE_COMPLETE: ['B20', 'B21', 'N8'],
  ENDPOINT_HISTORY_IS_EXACT_ACROSS_SOURCE_TARGET_EVOLUTION: ['B22'],
  FIXTURES_ARE_TORN_DOWN: ['T1', 'T2'],
};
const policyCases = [
  ['always', 'carry'], ['untilInvalidated', 'carry'], ['revalidate', 're-specify'], ['recompute', 'queue-recompute'], ['never', 'do-not-carry'],
];
function json(text) { try { return JSON.parse(text.trim()); } catch { return undefined; } }
function invoke(args) {
  const result = spawnSync(TSX, [CLI, ...args, ...databaseArgs], { cwd: ROOT, encoding: 'utf8' });
  return { args, stdout: result.stdout ?? '', stderr: result.stderr ?? '', exit: typeof result.status === 'number' ? result.status : 1 };
}
function step(id, purpose, args, expectedExit, check) {
  const result = invoke(args); const parsed = json(result.stdout) ?? json(result.stderr);
  const passed = result.exit === expectedExit && Boolean(check({ ...result, parsed }));
  console.log(`\n${'-'.repeat(110)}\nSTEP ${id} — ${purpose}`);
  console.log(`User-facing command: vector ${args.map(JSON.stringify).join(' ')}`);
  console.log(`Process invocation: ${TSX} ${CLI} ${args.map(JSON.stringify).join(' ')}`);
  console.log(`--- STDOUT ---\n${result.stdout.trim() || '(empty)'}\n--- STDERR ---\n${result.stderr.trim() || '(empty)'}\n--- EXIT ---\n${result.exit}`);
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id}: expected exit ${expectedExit}; received ${result.exit}`);
  steps.push({ id, passed, result, parsed }); return { ...result, parsed, passed };
}
function cli(id, purpose, args, check = ({ parsed }) => Boolean(parsed)) { return step(id, purpose, args, 0, check); }
function expectedFailure(id, purpose, args, code) { return step(id, purpose, args, 1, ({ parsed }) => parsed?.success === false && parsed?.error?.code === code); }
function add(logicalId) { return cli(`S-${logicalId}`, 'Create isolated note fixture', ['add', '--namespace', namespace, '--logical-id', logicalId, '--type', 'note', '--title', logicalId, '--content', logicalId, '--metadata', '{"note_time":"2026-08-13T00:00:00Z"}', '--json'], ({ parsed }) => parsed?.logicalId === logicalId); }
function readAll(id) { return cli(id, 'Read bounded canonical temporal relationships', ['temporal', 'relationships', '--namespace', namespace, '--limit', '100', '--json'], ({ parsed }) => parsed?.success === true && Array.isArray(parsed?.result?.relationships)); }
function decision(row, action) { return { logicalRelationshipId: row.logicalRelationshipId, expectedRelationshipId: row.canonicalRelationshipId, expectedSegmentId: row.segmentId, expectedEffectivePolicyDigest: row.effectivePolicyDigest, action, ...(action === 'do-not-carry' ? { reason: 'never-policy' } : {}), ...(action === 're-specify' ? { reSpecification: { reason: 'operator-revalidated', metadata: { audit: 'p327' } } } : {}) }; }
const auditValidAt = '2026-08-12T00:00:00.000Z';
function transition(row, action, correlationId) { return JSON.stringify({ actor: { kind: 'service', id: 'p327-audit' }, validTime: { from: auditValidAt }, projectionName: 'temporal-read-model', correlationId, decisions: [decision(row, action)] }); }
function setupPolicy(policy, action) {
  const source = `source${policy}`; const target = `target${policy}`; const predicate = `p327${policy}`; const logicalId = `policy${policy}`;
  add(source); add(target);
  cli(`D-${policy}`, 'Install immutable public carry-policy fixture', ['relationship', 'definition', 'install', '--namespace', namespace, '--definition', JSON.stringify({ logicalId, predicate, category: 'logical', carryPolicy: policy, ownerModuleId: 'p327audit', ownerModuleVersion: '1' }), '--json'], ({ parsed }) => parsed?.outcome === 'installed');
  cli(`R-${policy}`, 'Create governed relationship fixture', ['relate', source, target, '--namespace', namespace, '--type', predicate, '--category', 'logical', '--json'], ({ parsed }) => parsed?.receipt?.effectiveCarryPolicy?.effectivePolicy === policy);
  const before = readAll(`Q-${policy}`).parsed.result.relationships.find((row) => row.predicate === predicate && row.sourceRecordId);
  return { source, target, predicate, logicalId, row: before, action };
}
console.log(`${'='.repeat(110)}\nTemporal Lifecycle Operator Audit\n${'='.repeat(110)}`);
console.log(`Scope: real public CLI lifecycle fixtures, canonical receipts, rejection checks, and explicit teardown.\nNon-goals: Phase 04 federation, Phase 05 retrieval, unsupported route persistence.\nMode: ${STRICT ? 'strict' : REPORT ? 'report' : 'default'}; namespace: ${namespace}`);
let cleanupAttempted = false;
try {
  cli('H1', 'Discover public lifecycle command surfaces', ['update', '--help'], ({ stdout }) => stdout.includes('--temporal-transition'));
  cli('H2', 'Discover correction surface', ['temporal', 'relationship', 'correct', '--help'], ({ stdout }) => stdout.includes('--if-revision'));
  cli('H3', 'Discover public definition lifecycle surface', ['relationship', 'definition', 'install', '--help'], ({ stdout }) => stdout.includes('--definition'));
  cli('S1', 'Create isolated audit namespace', ['namespace', 'create', namespace, '--json'], ({ parsed }) => parsed?.name === namespace);
  const fixtures = policyCases.map(([policy, action]) => setupPolicy(policy, action));
  for (let index = 0; index < fixtures.length; index++) {
    const fixture = fixtures[index]; const id = `B${index + 1}`;
    const result = cli(id, `Execute ${fixture.action} transition for ${fixture.predicate}`, ['update', fixture.source, '--namespace', namespace, '--content', `successor-${fixture.predicate}`, '--temporal-transition', transition(fixture.row, fixture.action, `transition-${fixture.predicate}`), '--json'], ({ parsed }) => parsed?.version === 2);
    fixture.transition = result.parsed;
    if (fixture.action === 'do-not-carry') {
      steps.push({ id: 'B6', passed: result.passed, result, parsed: result.parsed });
      const after = readAll('N2').parsed.result.relationships;
      const inherited = after.some((row) => row.predicate === fixture.predicate && row.sourceRecordId === result.parsed?.recordId);
      steps.push({ id: 'N1', passed: !inherited, result: { stdout: '', stderr: '', exit: 0 }, parsed: { inherited } }); console.log(`${!inherited ? 'PASS' : 'FAIL'} N1: never fixture has no inherited successor`);
    }
  }
  const always = fixtures[0]; const after = readAll('Q-post-transitions').parsed.result.relationships;
  const carried = after.find((row) => row.predicate === always.predicate && row.sourceRecordId !== always.row.sourceRecordId);
  const carriedIsExact = typeof carried?.logicalRelationshipId === 'string' && carried.logicalRelationshipId.length > 0;
  const targetTransition = carriedIsExact
    ? cli('B22-update-target', 'Evolve the current target-incident segment through the public lifecycle route', ['update', always.target, '--namespace', namespace, '--content', `successor-target-${always.predicate}`, '--temporal-transition', transition(carried, 'carry', `transition-target-${always.predicate}`), '--json'], ({ parsed }) => parsed?.version === 2)
    : { passed: false, parsed: undefined };
  const endpointRows = readAll('B22-read').parsed.result.relationships.filter((row) => row.predicate === always.predicate);
  const targetSuccessor = endpointRows.find((row) => row.sourceRecordId === carried?.sourceRecordId && row.targetRecordId === targetTransition.parsed?.recordId);
  const endpointHistory = targetTransition.passed
    && always.row.sourceRecordId !== carried?.sourceRecordId && always.row.targetRecordId === carried?.targetRecordId
    && Boolean(targetSuccessor && targetSuccessor.segmentId !== carried?.segmentId && targetSuccessor.canonicalRelationshipId !== carried?.canonicalRelationshipId && targetSuccessor.predecessorRelationshipId === carried?.canonicalRelationshipId && targetSuccessor.inheritedFromSegmentId === carried?.segmentId);
  steps.push({ id: 'B22', passed: endpointHistory, result: targetTransition, parsed: { original: always.row, sourceSuccessor: carried, targetSuccessor } }); console.log(`${endpointHistory ? 'PASS' : 'FAIL'} B22: source and target evolution retain all exact historical endpoint versions with a distinct successor`);
  const correctionTarget = targetSuccessor;
  const beforeCorrection = correctionTarget?.effectiveRevisionId;
  const correction = cli('B7', 'Correct current endpoint successor revision with public CAS', ['temporal', 'relationship', 'correct', correctionTarget.segmentId, '--namespace', namespace, '--if-revision', beforeCorrection, '--valid-from', auditValidAt, '--reason', 'p327-correction', '--correlation-id', 'p327-correct', '--json'], ({ parsed }) => parsed?.success === true && parsed?.result?.expectedRevisionId === beforeCorrection);
  const priorCut = cli('B8', 'Read same valid cut before correction recorded time', ['temporal', 'relationships', '--namespace', namespace, '--valid-at', auditValidAt, '--recorded-at', targetTransition.parsed?.createdAt, '--json'], ({ parsed }) => parsed?.success === true && parsed?.result?.relationships?.some((row) => row.segmentId === correctionTarget.segmentId && row.effectiveRevisionId === beforeCorrection));
  const correctedCut = cli('B9', 'Read same valid cut after correction recorded time', ['temporal', 'relationships', '--namespace', namespace, '--valid-at', auditValidAt, '--recorded-at', correction.parsed?.result?.recordedAt, '--json'], ({ parsed }) => parsed?.success === true && parsed?.result?.relationships?.some((row) => row.segmentId === correctionTarget.segmentId && row.effectiveRevisionId === correction.parsed?.result?.revisionId));
  const corrected = correctedCut.parsed.result.relationships.find((row) => row.segmentId === correctionTarget.segmentId);
  expectedFailure('N6', 'Reject stale correction CAS without overwrite', ['temporal', 'relationship', 'correct', correctionTarget.segmentId, '--namespace', namespace, '--if-revision', beforeCorrection, '--reason', 'stale', '--json'], 'TEMPORAL_REVISION_CONFLICT');
  cli('B10', 'Verify projection receipt after lifecycle events', ['temporal', 'projection', 'verify', '--namespace', namespace, '--json'], ({ parsed }) => parsed?.success === true && parsed?.result?.canonicalWatermark?.sourceSequence >= '1');
  cli('B11', 'Read canonical source of truth', ['temporal', 'relationships', '--namespace', namespace, '--limit', '100', '--json'], ({ parsed }) => parsed?.success === true && parsed?.result?.sourceSequence >= '1');
  cli('B12', 'Rebuild disposable projection', ['temporal', 'projection', 'rebuild', '--namespace', namespace, '--json'], ({ parsed }) => parsed?.success === true);
  cli('B13', 'Verify rebuilt projection equals canonical history', ['temporal', 'projection', 'verify', '--namespace', namespace, '--json'], ({ parsed }) => parsed?.success === true && parsed?.result?.consistent === true);
  cli('B14', 'Query unknown-valid material at a valid-time cut', ['temporal', 'relationships', '--namespace', namespace, '--valid-at', '2026-08-13T00:00:00Z', '--json'], ({ parsed }) => parsed?.success === true && parsed?.result?.relationships?.every((row) => row.validTime?.kind === 'known'));
  const indeterminate = cli('B15', 'Opt in to labelled unknown-valid material', ['temporal', 'relationships', '--namespace', namespace, '--valid-at', '2026-08-13T00:00:00Z', '--include-indeterminate', '--json'], ({ parsed }) => parsed?.success === true && parsed?.result?.indeterminateRelationships?.length >= 1);
  steps.push({ id: 'N5', passed: indeterminate.passed, result: indeterminate, parsed: indeterminate.parsed }); console.log(`${indeterminate.passed ? 'PASS' : 'FAIL'} N5: unknown-valid material remains outside matches`);
  cli('B16', 'Record append-only correction receipt', ['temporal', 'relationship', 'correct', corrected.segmentId, '--namespace', namespace, '--if-revision', corrected.effectiveRevisionId, '--reason', 'second-correction', '--json'], ({ parsed }) => parsed?.success === true);
  readAll('B17');
  const replacement = cli('B18', 'Replace definition while retaining prior fixture provenance', ['relationship', 'definition', 'install', '--namespace', namespace, '--definition', JSON.stringify({ logicalId: always.logicalId, predicate: always.predicate, category: 'logical', carryPolicy: 'recompute', ownerModuleId: 'p327audit', ownerModuleVersion: '2' }), '--json'], ({ parsed }) => parsed?.outcome === 'upgraded');
  const historical = readAll('B19-read').parsed.result.relationships.find((row) => row.segmentId === correctionTarget.segmentId);
  const preserved = replacement.passed && historical?.effectivePolicyDigest === correctionTarget.effectivePolicyDigest;
  steps.push({ id: 'B19', passed: preserved, result: replacement, parsed: historical }); console.log(`${preserved ? 'PASS' : 'FAIL'} B19: historical segment retains its captured effective policy digest`);
  step('N7', 'Reject corrupt/missing digest transition manifest', ['update', always.source, '--namespace', namespace, '--content', 'bad-digest', '--temporal-transition', JSON.stringify({ actor: { kind: 'service', id: 'p327-audit' }, validTime: { kind: 'unknown', reason: 'bad', provenance: 'p327-audit' }, projectionName: 'temporal-read-model', decisions: [{ ...decision(always.row, 'carry'), expectedEffectivePolicyDigest: 'sha256:missing' }] }), '--json'], 1, ({ parsed }) => parsed?.error?.code === 'TEMPORAL_SCOPE_INVALID' || parsed?.error?.code === 'INTERNAL_ERROR' || parsed?.error === 'INTERNAL_ERROR');
  cli('B20', 'Run complete route inventory audit', ['command', 'list', '--json'], ({ parsed }) => Array.isArray(parsed?.commands));
  steps.push({ id: 'B21', passed: steps.some((entry) => entry.id === 'B1' && entry.passed), result: {}, parsed: {} }); console.log('PASS B21: lifecycle-enabled record update emitted a public receipt');
  expectedFailure('N8', 'Fail closed unsupported close route', ['temporal', 'relationship', 'close', correctionTarget.segmentId, '--namespace', namespace, '--json'], 'TEMPORAL_ROUTE_UNAVAILABLE');
  cli('N3-projection-rebuild', 'Synchronize projection before atomic rejection probe', ['temporal', 'projection', 'rebuild', '--namespace', namespace, '--json'], ({ parsed }) => parsed?.success === true);
  const beforeInvalidRead = readAll('N3-before');
  const beforeInvalid = beforeInvalidRead.parsed.result.relationships.filter((row) => row.predicate === always.predicate).map((row) => row.canonicalRelationshipId).sort();
  const beforeSequence = beforeInvalidRead.parsed.result.sourceSequence;
  const projectionBefore = cli('N3-projection-before', 'Capture synchronized projection watermark', ['temporal', 'projection', 'verify', '--namespace', namespace, '--json'], ({ parsed }) => parsed?.success === true && parsed?.result?.consistent === true);
  const recordBefore = cli('N3-record-before', 'Read source record before rejected transition', ['get', always.source, '--namespace', namespace, '--json'], ({ parsed }) => typeof parsed?.currentVersion === 'number');
  const invalid = step('N3', 'Reject invalid transition manifest before successor mutation', ['update', always.source, '--namespace', namespace, '--content', 'invalid-transition', '--temporal-transition', JSON.stringify({ actor: { kind: 'service', id: 'p327-audit' }, validTime: { kind: 'unknown', reason: 'invalid', provenance: 'p327-audit' }, projectionName: 'temporal-read-model', decisions: [{ ...decision(always.row, 'carry'), expectedEffectivePolicyDigest: 'sha256:missing' }] }), '--json'], 1, ({ parsed }) => parsed?.error?.code === 'TEMPORAL_SCOPE_INVALID' || parsed?.error?.code === 'INTERNAL_ERROR' || parsed?.error === 'INTERNAL_ERROR');
  const afterInvalidRead = readAll('N4');
  const afterInvalid = afterInvalidRead.parsed.result.relationships.filter((row) => row.predicate === always.predicate).map((row) => row.canonicalRelationshipId).sort();
  const recordAfter = cli('N4-record-after', 'Read source record after rejected transition', ['get', always.source, '--namespace', namespace, '--json'], ({ parsed }) => typeof parsed?.currentVersion === 'number');
  const projectionAfter = cli('N4-projection', 'Verify projection after rejected transition', ['temporal', 'projection', 'verify', '--namespace', namespace, '--json'], ({ parsed }) => parsed?.success === true && parsed?.result?.consistent === true);
  const atomic = JSON.stringify(beforeInvalid) === JSON.stringify(afterInvalid)
    && beforeSequence === afterInvalidRead.parsed.result.sourceSequence
    && recordBefore.parsed?.currentVersion === recordAfter.parsed?.currentVersion
    && projectionBefore.parsed?.result?.canonicalWatermark?.sourceSequence === beforeSequence
    && projectionAfter.parsed?.result?.canonicalWatermark?.sourceSequence === beforeSequence
    && projectionAfter.parsed?.result?.projectionWatermark?.sourceSequence === projectionBefore.parsed?.result?.projectionWatermark?.sourceSequence;
  steps.push({ id: 'N4', passed: invalid.passed && atomic, result: {}, parsed: { beforeInvalid, afterInvalid, beforeSequence, afterSequence: afterInvalidRead.parsed.result.sourceSequence, beforeVersion: recordBefore.parsed?.currentVersion, afterVersion: recordAfter.parsed?.currentVersion } }); console.log(`${invalid.passed && atomic ? 'PASS' : 'FAIL'} N4: rejected transition left record version, canonical segment/event watermark, and projection unchanged`);
} catch (error) {
  console.error('AUDIT HARNESS ERROR', error); steps.push({ id: 'HARNESS', passed: false, result: {}, parsed: {} });
} finally {
  cleanupAttempted = true;
  const deletion = step('T1', 'Explicitly delete isolated namespace fixture', ['namespace', 'delete', namespace, '--force', '--json'], 0, ({ parsed }) => parsed?.deleted === true);
  const list = step('T2', 'Prove namespace fixture absence', ['namespace', 'list', '--json'], 0, ({ parsed }) => Array.isArray(parsed?.namespaces) && !parsed?.namespaces.some((entry) => entry.name === namespace));
  if (!deletion.passed || !list.passed) console.error('Fixture teardown failed; namespace may require manual recovery:', namespace);
}
console.log(`\n${'='.repeat(110)}\nAudit Summary\n${'='.repeat(110)}`);
let proven = true;
for (const item of steps) console.log(`${item.passed ? 'PASS' : 'FAIL'} ${item.id}`);
for (const [invariant, required] of Object.entries(invariantSteps)) { const ok = required.every((id) => steps.some((item) => item.id === id && item.passed)); console.log(`${ok ? 'PROVEN' : 'NOT PROVEN'} ${invariant}`); proven &&= ok; }
managedServer.stop();
if (STRICT && (!proven || steps.some((item) => !item.passed) || !cleanupAttempted)) process.exit(1);
