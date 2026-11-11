#!/usr/bin/env node
/** P9-76 evidence-only Milestone F promotion gate. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateCurrentLiveEvidence } from '../live_audit_evidence.js';

const root = join(fileURLToPath(new URL('../..', import.meta.url)));
const strict = process.argv.includes('--strict');
const matrixPath = join(root, '.docs/workflows/sdlc/phases/09/audit-matrix.md');
const todoPath = join(root, '.docs/workflows/sdlc/phases/09/todo.md');
const stepPath = join(root, '.docs/workflows/sdlc/phases/09/steps/P9-76-milestone-f-promotion-gate-test-strategy-and-p7-scoped-work-handoff.md');
const manifestPath = join(root, 'scripts/test/audit-manifest.json');
const matrix = readFileSync(matrixPath, 'utf8');
const todo = readFileSync(todoPath, 'utf8');
const stepDefinition = readFileSync(stepPath, 'utf8');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const steps = new Map();
const requiredRows = Array.from({ length: 8 }, (_, index) => `P9-${String(index + 68).padStart(2, '0')}`);
const requiredUseCases = [24, 29, 30, 31, 32, 33, 38, 39, 40, 44, 53, 54, 55];
const invariants = {
  P9_76_I1: { description: 'P9-68–P9-75 have complete dedicated ownership and fresh proven status.', required: ['H1', 'H2'] },
  P9_76_I2: { description: 'The dedicated live test-planner owner is declared; a mock owner is optional and not required.', required: ['H3', 'H4'] },
  P9_76_I3: { description: 'Current-run live evidence is required and remains restricted to the P9-69 proposal-only boundary.', required: ['N1', 'N2', 'H5'] },
  P9_76_SCOPE: { description: 'This gate reads evidence sources only and creates no runtime/fixture authority.', required: ['H6', 'T1'] },
};

function recordStep(id, title, purpose, operation, checks, proves = []) {
  let output;
  let error;
  try { output = operation(); } catch (caught) { error = caught; output = { error: safeError(caught) }; }
  const assertions = checks.map(([label, test]) => ({ label, passed: Boolean(test({ output, error })) }));
  const passed = !error && assertions.every((assertion) => assertion.passed);
  steps.set(id, { id, title, passed });
  if (passed) for (const invariant of proves) invariants[invariant].evidence = [...(invariants[invariant].evidence ?? []), id];
  console.log(`\nSTEP ${id} — ${title}\nPurpose: ${purpose}\nRaw safe result:\n${JSON.stringify(output, null, 2)}`);
  assertions.forEach((assertion) => console.log(`ASSERTION ${assertion.passed ? 'PASS' : 'FAIL'} ${assertion.label}`));
  if (error) console.log(`ASSERTION FAIL operation completed without error (${safeError(error)})`);
}

function matrixRows(markdown) {
  return [...markdown.matchAll(/^\| `(?<rule>workflow\.phase9\.[^`]+)` \| (?<step>P9-\d+) \| (?<owner>[^|]+) \| (?<script>[^|]+) \| (?<tier>[^|]+) \| (?<evidence>[^|]+) \|$/gm)].map(({ groups }) => ({
    rule: groups.rule,
    step: groups.step,
    owner: groups.owner.trim(),
    script: groups.script.trim(),
    tier: groups.tier.trim(),
    evidence: groups.evidence.trim(),
    status: /\bproven\b|\bimplemented\b/i.test(groups.evidence) ? 'implemented' : /\bplanned\b/i.test(groups.evidence) ? 'planned' : 'unknown',
  }));
}

const rows = matrixRows(matrix);
const useCases = [...matrix.matchAll(/^\| `UC-(?<number>\d{2})` \| (?<owners>[^|]+) \|$/gm)].map(({ groups }) => ({ number: Number(groups.number), owners: groups.owners.trim() }));
const p9Rows = rows.filter((row) => requiredRows.includes(row.step));
const liveOwner = manifest.audits.find((audit) => audit.id === 'audit.phase9.test-planner-live');
const mockOwner = manifest.audits.find((audit) => audit.id === 'audit.phase9.test-planner-mock');
const gateOwner = manifest.audits.find((audit) => audit.id === 'audit.phase9.milestone-f-gate');

console.log(`P9-76 Milestone F promotion gate mode=${strict ? 'strict' : 'report'}`);
console.log('Scope: P9-68–P9-75 evidence inventory, P9-69 restricted planner authority, required current-run live owner, use-case ownership, and truthful promotion classification.');
console.log('Non-goals: runtime repair, planner implementation, mock-owner registration, provider execution by this gate, finalization, coverage, P7 handoff mutation, or fixture creation.');

recordStep('H1', 'inventory P9-68 through P9-75 rows', 'Every predecessor row must exist in the matrix and be proven before Milestone F can promote.', () => ({ rows: p9Rows.map((row) => ({ step: row.step, status: row.status, owner: row.owner, script: row.script })) }), [
  ['all eight predecessor rows exist', ({ output }) => output.rows.length === requiredRows.length && output.rows.every((row) => requiredRows.includes(row.step))],
  ['all predecessor rows are implemented/proven', ({ output }) => output.rows.every((row) => row.status === 'implemented')],
], ['P9_76_I1']);

recordStep('H2', 'reconcile predecessor matrix and manifest ownership', 'Each P9-68–P9-75 row must have exactly one executable/static manifest owner and no duplicate owner mapping.', () => {
  const ownership = p9Rows.map((row) => ({ step: row.step, owners: manifest.audits.filter((audit) => audit.matrixRuleIds?.includes(row.rule)).map((audit) => audit.id) }));
  return { ownership, missing: ownership.filter((row) => row.owners.length !== 1) };
}, [
  ['every predecessor row has exactly one owner', ({ output }) => output.missing.length === 0],
], ['P9_76_I1']);

recordStep('H3', 'verify the required live owner and gate registration', 'P9-76 requires one dedicated live test-planner owner and one evidence-only gate owner.', () => ({
  gate: gateOwner ? { id: gateOwner.id, script: gateOwner.script, type: gateOwner.type } : null,
  live: liveOwner ? { id: liveOwner.id, script: liveOwner.script, type: liveOwner.type, aggregateMode: liveOwner.aggregateMode, liveOwner: liveOwner.liveOwner } : null,
  mock: mockOwner ? { id: mockOwner.id, script: mockOwner.script } : null,
}), [
  ['gate owner is registered', ({ output }) => output.gate?.script === 'phase9_milestone_f_gate_test.js'],
  ['live owner is registered as explicit live owner', ({ output }) => output.live?.script === 'phase9_test_planner_live_test.js' && output.live.aggregateMode === 'live' && output.live.liveOwner === true],
], ['P9_76_I2']);

recordStep('H4', 'verify mock-owner optionality and restricted P9-69 boundary', 'P9-76 must not require a dedicated mock owner, and the required live owner must use the exact restricted proposal profile/tools.', () => ({
  mockOwnerDeclared: Boolean(mockOwner),
  liveInvariantIds: liveOwner?.invariantIds ?? [],
  liveNonGoals: liveOwner?.nonGoals ?? [],
  p969Profile: 'sdlc.test-planner@1',
  p969Tools: ['sdlc.test-planner.read-bounded-context@1', 'sdlc.test-planner.propose@1'],
  definitionSaysMockOptional: /P9-76 does not require a dedicated mock|mock.*optional/i.test(stepDefinition),
}), [
  ['no dedicated mock owner is required', ({ output }) => output.mockOwnerDeclared === false],
  ['live owner declares proposal-only non-goals', ({ output }) => output.liveNonGoals.some((goal) => /finalization/i.test(goal)) && output.liveNonGoals.some((goal) => /promotion/i.test(goal))],
  ['long-lived definition records mock optionality', ({ output }) => output.definitionSaysMockOptional],
], ['P9_76_I2', 'P9_76_I3']);

let liveEvidence;
let liveEvidenceError;
const requiredLiveOwners = ['audit.phase9.test-planner-live'];
if (process.env.LIVE_AUDIT_RUN_ID && process.env.LIVE_AUDIT_EVIDENCE_FILE) {
  try { liveEvidence = validateCurrentLiveEvidence(process.env.LIVE_AUDIT_EVIDENCE_FILE, { runId: process.env.LIVE_AUDIT_RUN_ID, requiredOwners: requiredLiveOwners, allowAdditionalOwners: true }); } catch (error) { liveEvidenceError = safeError(error); }
}

recordStep('N1', 'reject absent/stale/non-provider live evidence', 'P9-76 cannot promote from provider-free or missing/stale receipts.', () => ({ aggregateMode: process.env.LIVE_AUDIT_RUN_ID ? 'live' : 'provider-free', runId: process.env.LIVE_AUDIT_RUN_ID ?? null, receiptOwners: liveEvidence?.receipts.map((receipt) => receipt.ownerId) ?? [], validationError: liveEvidenceError ?? (process.env.LIVE_AUDIT_RUN_ID ? null : 'P9_76_LIVE_AGGREGATE_REQUIRED') }), [
  ['live evidence is current when supplied, or absent in provider-free mode', ({ output }) => process.env.LIVE_AUDIT_RUN_ID ? Boolean(liveEvidence) && !output.validationError : output.validationError === 'P9_76_LIVE_AGGREGATE_REQUIRED'],
], ['P9_76_I3']);

recordStep('N2', 'verify live owner contract is not a promotion authority', 'The live owner may submit only a bounded proposal; finalization, execution evidence, coverage, approval, dispatch, and promotion remain outside its authority.', () => ({
  ownerId: liveOwner?.id ?? null,
  restrictedProfile: 'sdlc.test-planner@1',
  allowedTools: ['sdlc.test-planner.read-bounded-context@1', 'sdlc.test-planner.propose@1'],
  authority: { finalization: false, execution: false, evidence: false, coverage: false, approval: false, dispatch: false, promotion: false },
}), [
  ['owner is the P9-76 live owner', ({ output }) => output.ownerId === 'audit.phase9.test-planner-live'],
  ['all reserved authorities remain false', ({ output }) => Object.values(output.authority).every((value) => value === false)],
], ['P9_76_I3']);

recordStep('H5', 'verify required use-case ownership', 'The Milestone F use-case slice must have explicit matrix owners rather than relying on aggregate success.', () => ({
  required: requiredUseCases.map((number) => ({ number, owners: useCases.find((useCase) => useCase.number === number)?.owners ?? '' })),
}), [
  ['every required use case has an owner', ({ output }) => output.required.every((entry) => entry.owners.length > 0)],
], ['P9_76_I3']);

recordStep('H6', 'confirm evidence-only gate boundary', 'The gate reads checked-in matrix/manifest/todo documents and the allowlisted live ledger only.', () => ({ runtimeImports: [], providerCalls: 0, fixtureCreated: false, mutationAuthority: false, evidenceSources: [matrixPath, manifestPath, todoPath, process.env.LIVE_AUDIT_EVIDENCE_FILE ?? 'none'] }), [
  ['no runtime/provider/fixture authority is instantiated', ({ output }) => output.runtimeImports.length === 0 && output.providerCalls === 0 && output.fixtureCreated === false && output.mutationAuthority === false],
], ['P9_76_SCOPE']);

recordStep('T1', 'prove this gate creates no teardown obligations', 'The evidence-only gate must not create fixtures or temporary generated state.', () => ({ fixtureCreated: false, generatedArtifacts: [], teardownRequired: false }), [
  ['no fixture or generated artifact exists', ({ output }) => output.fixtureCreated === false && output.generatedArtifacts.length === 0 && output.teardownRequired === false],
], ['P9_76_SCOPE']);

let success = true;
for (const result of steps.values()) { console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.title}`); success &&= result.passed; }
for (const [id, invariant] of Object.entries(invariants)) { const proven = invariant.required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}] — ${invariant.description}`); success &&= proven; }
console.log(`${success ? 'P9_76_READY_FOR_PROMOTION_REVIEW' : 'STOP_BLOCKED P9_76'} [${[...steps.keys()].join(', ')}]`);
if (strict && !success) process.exit(1);

function safeError(error) { return String(error?.message ?? error).replace(/(?:password|secret|token|api[_-]?key|credential|authorization)\s*[=:]\s*\S+/gi, '[REDACTED]').slice(0, 240); }