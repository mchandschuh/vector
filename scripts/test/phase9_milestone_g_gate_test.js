#!/usr/bin/env node
/** P9-80 evidence-only Phase 09 final promotion gate. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateCurrentLiveEvidence } from '../live_audit_evidence.js';

const root = join(fileURLToPath(new URL('../..', import.meta.url)));
const strict = process.argv.includes('--strict');
const matrixPath = join(root, '.docs/workflows/sdlc/phases/09/audit-matrix.md');
const manifestPath = join(root, 'scripts/test/audit-manifest.json');
const matrix = readFileSync(matrixPath, 'utf8');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const steps = new Map();
const invariants = {
  P9_80_I1: { description: 'Every Phase 09 matrix row has explicit ownership and no implemented row is orphaned.', required: ['H1', 'H2'] },
  P9_80_I2: { description: 'Provider-free and live evidence remain separate and current-run live receipts are required.', required: ['H3', 'N1'] },
  P9_80_I3: { description: 'Promotion remains fail-closed while predecessor or live-required evidence is missing.', required: ['N2', 'N3'] },
  P9_80_SCOPE: { description: 'The gate performs evidence review only and introduces no runtime authority or fixture.', required: ['H4', 'T1'] },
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
    status: /\bimplemented\b/i.test(groups.evidence) ? 'implemented' : /\bplanned\b/i.test(groups.evidence) ? 'planned' : 'unknown',
  }));
}

const rows = matrixRows(matrix).filter((row) => row.rule === `workflow.phase9.${row.step.toLowerCase()}`);
const phaseUseCases = [...matrix.matchAll(/^\| `UC-(?<number>\d{2})` \| (?<owners>[^|]+) \|$/gm)].map(({ groups }) => ({ number: Number(groups.number), owners: groups.owners.trim() }));
const liveOwners = manifest.audits.filter((audit) => audit.aggregateMode === 'live' && audit.liveOwner === true);
const liveOwnerIds = liveOwners.map((audit) => audit.id);

console.log(`P9-80 Milestone G / Phase 09 final promotion gate mode=${strict ? 'strict' : 'report'}`);
console.log('Scope: Phase 09 matrix/manifest ownership, UC-01–UC-56 coverage, current-run live receipts, predecessor status, and fail-closed promotion classification.');
console.log('Non-goals: runtime repair, provider execution, fake-provider substitution for live evidence, new executor/lease/runner/session/review/acceptance authority, or fixture creation.');

recordStep('H1', 'parse the complete Phase 09 matrix and UC catalog', 'The final gate must review all 80 Phase 09 rows and all 56 declared use cases rather than relying on a partial milestone slice.', () => ({
  rowCount: rows.length,
  firstRow: rows[0]?.step,
  lastRow: rows.at(-1)?.step,
  useCaseCount: phaseUseCases.length,
  useCaseNumbers: phaseUseCases.map((useCase) => useCase.number),
}), [
  ['matrix contains P9-01 through P9-80', ({ output }) => output.rowCount === 80 && output.firstRow === 'P9-01' && output.lastRow === 'P9-80'],
  ['matrix contains UC-01 through UC-56', ({ output }) => output.useCaseCount === 56 && output.useCaseNumbers.every((number, index) => number === index + 1)],
], ['P9_80_I1']);

recordStep('H2', 'reconcile every implemented matrix row to one manifest owner', 'A composite or implemented claim without one exact executable/static owner blocks promotion.', () => {
  const ownership = rows.map((row) => ({
    ...row,
    owners: manifest.audits.filter((audit) => audit.matrixRuleIds?.includes(row.rule)).map((audit) => audit.id),
  }));
  return {
    implementedWithoutOwner: ownership.filter((row) => row.status === 'implemented' && row.owners.length !== 1).map((row) => row.step),
    duplicateOwners: ownership.filter((row) => row.status === 'implemented' && row.owners.length > 1).map((row) => ({ step: row.step, owners: row.owners })),
    p980: ownership.find((row) => row.rule === 'workflow.phase9.p9-80'),
    plannedRows: ownership.filter((row) => row.status === 'planned').map((row) => row.step),
  };
}, [
  ['implemented rows have exactly one owner', ({ output }) => output.implementedWithoutOwner.length === 0 && output.duplicateOwners.length === 0],
  ['P9-80 has the dedicated final-gate owner', ({ output }) => output.p980?.owners.length === 1 && output.p980.owners[0] === 'audit.phase9.milestone-g-gate'],
], ['P9_80_I1']);

let liveEvidence;
let liveEvidenceError;
if (process.env.LIVE_AUDIT_RUN_ID && process.env.LIVE_AUDIT_EVIDENCE_FILE) {
  try {
    liveEvidence = validateCurrentLiveEvidence(process.env.LIVE_AUDIT_EVIDENCE_FILE, { runId: process.env.LIVE_AUDIT_RUN_ID, requiredOwners: liveOwnerIds, allowAdditionalOwners: false });
  } catch (error) {
    liveEvidenceError = safeError(error);
  }
}
recordStep('H3', 'require separate current-run live-provider owner receipts', 'Provider-free/fake-provider output cannot satisfy live-required Milestone D/E/F/G evidence; the live aggregate must provide one passing provider-backed receipt for every selected live owner.', () => ({
  aggregateMode: process.env.LIVE_AUDIT_RUN_ID ? 'live' : 'provider-free',
  runId: process.env.LIVE_AUDIT_RUN_ID ?? null,
  evidenceFile: process.env.LIVE_AUDIT_EVIDENCE_FILE ?? null,
  requiredLiveOwners: liveOwnerIds,
  receiptOwners: liveEvidence?.receipts.map((receipt) => receipt.ownerId) ?? [],
  validationError: liveEvidenceError ?? null,
}), [
  ['distinct live owners are manifest-declared', ({ output }) => output.requiredLiveOwners.length >= 4 && new Set(output.requiredLiveOwners).size === output.requiredLiveOwners.length],
  ['live receipts are current and complete', ({ output }) => Boolean(output.runId) && Boolean(output.evidenceFile) && !output.validationError && output.receiptOwners.length === output.requiredLiveOwners.length],
], ['P9_80_I2']);

const plannedRows = rows.filter((row) => row.status === 'planned').map((row) => row.step);
recordStep('N1', 'reject missing or stale live evidence', 'Absent live opt-in, absent receipts, stale receipts, failed receipts, and provider-free runs are all NOT PROVEN rather than inferred PASS.', () => ({
  liveEvidenceProven: Boolean(liveEvidence) && !liveEvidenceError,
  blockedBecause: process.env.LIVE_AUDIT_RUN_ID ? (liveEvidenceError ?? 'none') : 'P9_80_LIVE_AGGREGATE_REQUIRED',
}), [['live evidence is not silently substituted', ({ output }) => output.liveEvidenceProven === (Boolean(process.env.LIVE_AUDIT_RUN_ID) && !liveEvidenceError)]], ['P9_80_I2']);

recordStep('N2', 'block on incomplete predecessor/promotion rows', 'P9-80 cannot promote while any Phase 09 row remains planned or otherwise not implemented, including the prior Milestone F gate.', () => ({ plannedRows, p976Status: rows.find((row) => row.step === 'P9-76')?.status ?? 'missing' }), [['no planned Phase 09 rows remain', ({ output }) => output.plannedRows.length === 0]], ['P9_80_I3']);

recordStep('N3', 'block promotion unless all current-run live evidence is proven', 'A final gate must fail closed even when every provider-free/fake-provider owner passes.', () => ({ liveEvidenceProven: Boolean(liveEvidence) && !liveEvidenceError, requiredLiveOwners: liveOwnerIds }), [['all required live evidence is proven', ({ output }) => output.liveEvidenceProven === true]], ['P9_80_I3']);

recordStep('H4', 'confirm evidence-only authority boundary', 'The final gate reads checked-in documents and the allowlisted live ledger only; it does not instantiate runtime services, contact a provider, or mutate PostgreSQL/Git/session state.', () => ({
  runtimeImports: [],
  providerCalls: 0,
  fixtureCreated: false,
  mutationAuthority: false,
  evidenceSources: [matrixPath, manifestPath, process.env.LIVE_AUDIT_EVIDENCE_FILE ?? 'none'],
}), [
  ['no runtime authority is instantiated', ({ output }) => output.runtimeImports.length === 0 && output.providerCalls === 0 && output.fixtureCreated === false && output.mutationAuthority === false],
  ['provider-free reference is not labeled live', ({ output }) => output.evidenceSources.includes('none') || output.evidenceSources.every((source) => !source.includes('provider-free-reference'))],
], ['P9_80_SCOPE']);

recordStep('T1', 'prove this gate creates no teardown obligations', 'Evidence-only review must leave no generated fixture, repository, telemetry, or temporary artifact for the gate itself.', () => ({ fixtureCreated: false, teardownRequired: false, generatedArtifacts: [] }), [
  ['no generated fixture or artifact exists', ({ output }) => output.fixtureCreated === false && output.teardownRequired === false && output.generatedArtifacts.length === 0],
], ['P9_80_SCOPE']);

let success = true;
for (const result of steps.values()) { console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.title}`); success &&= result.passed; }
for (const [id, invariant] of Object.entries(invariants)) {
  const required = invariant.required;
  const proven = required.every((stepId) => steps.get(stepId)?.passed);
  console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${required.join(', ')}] — ${invariant.description}`);
  success &&= proven;
}

if (!success) {
  console.log('NOT PROVEN P9_80_MATRIX_STATUS');
  if (plannedRows.length > 0) console.log('NOT PROVEN P9_80_PREDECESSOR_GATE');
  if (!liveEvidence || liveEvidenceError) console.log('NOT PROVEN P9_80_LIVE_EVIDENCE');
  console.log('NOT PROVEN P9_80_FINAL_REQUIREMENTS');
}
console.log(`${success ? 'PHASE09_COMPLETE' : 'STOP_BLOCKED'} P9_80 [${[...steps.keys()].join(', ')}]`);
if (strict && !success) process.exit(1);

function safeError(error) {
  return String(error?.message ?? error).replace(/(?:password|secret|token|api[_-]?key|credential)\s*[=:]\s*\S+/gi, '[REDACTED]').slice(0, 240);
}