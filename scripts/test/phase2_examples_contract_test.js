#!/usr/bin/env node
/** Static audit of canonical, target-state Phase 2 JSON examples. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const strict = process.argv.includes('--strict');
const examples = readFileSync(join(root, '.docs/workflows/sdlc/phases/02/examples.md'), 'utf8');
const blocks = [...examples.matchAll(/```json\n([\s\S]*?)\n```/g)].map((match) => JSON.parse(match[1]));
const steps = [];
const INVARIANTS = {
  CORE_ENVELOPE_IS_EXACT: ['B1'],
  REQUIRED_PHASE2_RESULT_SHAPES_ARE_DOCUMENTED: ['B2', 'B3', 'B4'],
  REJECTED_PLAN_DOCUMENTS_NON_PERSISTENCE: ['N1'],
};

console.log('Phase 2 Canonical Examples Audit');
console.log(`Repository: ${root}`);
console.log(`Mode: ${strict ? 'strict' : 'report'}`);
console.log('Scope: static target-state JSON examples only. Non-goals: command implementation and runtime CLI routing.');
for (const [id, required] of Object.entries(INVARIANTS)) console.log(`INVARIANT ${id} requires ${required.join(', ')}`);
step('B1', 'validate success envelope examples', ['CORE_ENVELOPE_IS_EXACT'], [
  ['snapshot success has core envelope', () => blocks.some((value) => value.success === true && value.action === 'sdlc snapshot capture' && typeof value.result === 'object')],
  ['evidence success has core envelope', () => blocks.some((value) => value.success === true && value.action === 'sdlc evidence show' && typeof value.result === 'object')],
  ['compound success has core envelope', () => blocks.some((value) => value.success === true && value.action === 'sdlc run ingest' && typeof value.result === 'object')],
]);
step('B2', 'validate snapshot component shape', ['REQUIRED_PHASE2_RESULT_SHAPES_ARE_DOCUMENTED'], [
  ['snapshot has exact identity, digest, completeness, and redactions', () => { const value = blocks.find((item) => item.action === 'sdlc snapshot capture'); const snapshot = value?.result?.snapshot; return Boolean(snapshot?.logicalId && snapshot?.recordId && snapshot?.digest && snapshot?.completeness && Array.isArray(snapshot?.redactions)); }],
]);
step('B3', 'validate applicability and finding shape', ['REQUIRED_PHASE2_RESULT_SHAPES_ARE_DOCUMENTED'], [
  ['applicability has state, exact refs, and evaluator provenance', () => { const value = blocks.find((item) => item.action === 'sdlc evidence show'); const decision = value?.result?.applicability?.[0]; return Boolean(decision?.state && decision?.assertionId && decision?.snapshot?.recordId && decision?.evaluatedBy?.policyId); }],
  ['finding has ID, severity, code, affected refs, disposition, and required evidence', () => { const value = blocks.find((item) => item.action === 'sdlc evidence show'); const finding = value?.result?.findings?.[0]; return Boolean(finding?.id && finding?.severity && finding?.code && finding?.affectedRefs?.length && finding?.disposition && finding?.requiredEvidence?.length); }],
]);
step('B4', 'validate compound receipt shape', ['REQUIRED_PHASE2_RESULT_SHAPES_ARE_DOCUMENTED'], [
  ['receipt records plan/source identity, created/unchanged facts, applicability, rollback, and external effects', () => { const receipt = blocks.find((item) => item.action === 'sdlc run ingest' && item.success)?.result?.receipt; return Boolean(receipt?.planId && receipt?.source?.idempotencyKey && receipt?.created && Array.isArray(receipt?.unchanged) && receipt?.applicability && receipt?.rollback && receipt?.externalEffects); }],
]);
step('N1', 'validate rejected plan shape', ['REJECTED_PLAN_DOCUMENTS_NON_PERSISTENCE'], [
  ['failure has exact core failure envelope', () => { const value = blocks.find((item) => item.success === false); return value?.action === 'sdlc run ingest' && value?.error?.code === 'EVIDENCE_APPLICABILITY_REJECTED' && typeof value?.error?.message === 'string'; }],
  ['failure states rollback non-persistence and scope reason', () => { const value = blocks.find((item) => item.success === false); return value?.error?.details?.rollback?.durableState === 'not-persisted' && value?.error?.details?.reasonCodes?.includes('SNAPSHOT_SCOPE_MISMATCH'); }],
]);

let success = true;
console.log('\nStep summary:');
for (const result of steps) { console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.title} | ${result.checks.map((check) => `${check.passed ? 'PASS' : 'FAIL'} ${check.label}`).join('; ')}`); success &&= result.passed; }
console.log('\nInvariant proof summary:');
for (const [id, required] of Object.entries(INVARIANTS)) { const proven = required.every((stepId) => steps.find((step) => step.id === stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${required.join(', ')}]`); success &&= proven; }
console.log(`\nAudit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);
function step(id, title, proves, checks) { console.log(`\nSTEP ${id}: ${title}`); console.log(`Proves: ${proves.join(', ')}`); const outcomes = checks.map(([label, test]) => { const passed = Boolean(test()); console.log(`ASSERTION ${passed ? 'PASS' : 'FAIL'}: ${label}`); return { label, passed }; }); steps.push({ id, title, checks: outcomes, passed: outcomes.every((check) => check.passed) }); }