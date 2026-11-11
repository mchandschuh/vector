#!/usr/bin/env node
/** Static adoption audit: records the Phase 3 baseline but does not claim runtime support. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const strict = process.argv.includes('--strict');
const read = (path) => readFileSync(join(root, path), 'utf8');
const projectLog = read('.docs/decisions.md');
const register = read('.docs/workflows/sdlc/phases/03/decisions.md');
const todo = read('.docs/workflows/sdlc/phases/03/todo.md');
const adoption = JSON.parse(read('.docs/workflows/sdlc/phases/03/decision-adoption.json'));
const steps = [];
const INVARIANTS = {
  PHASE3_DECISIONS_ARE_PROJECT_ADOPTED: ['B1', 'B2'],
  PHASE3_ADOPTION_PRESERVES_NEVER_POLICY_AND_ROUTE_COMPLETENESS: ['B1', 'B2'],
  PHASE3_OPEN_QUESTIONS_ARE_NOT_PRETENDED_RUNTIME: ['B1', 'N1'],
};

console.log('Phase 3 Decision Adoption Audit');
console.log(`Repository: ${root}`);
console.log(`Mode: ${strict ? 'strict' : 'report'}`);
console.log('Scope: decision adoption metadata only; temporal runtime capability is not proven.');
for (const [id, required] of Object.entries(INVARIANTS)) console.log(`INVARIANT ${id} requires ${required.join(', ')}`);
step('B1', 'inspect adopted project decision', [
  ['D10 adopted heading exists', () => projectLog.includes('## D10 — Phase 3 temporal correctness is generic, bitemporal, and fail-closed') && projectLog.includes('- **Status:** Adopted')],
  ['all decision IDs are explicitly adopted', () => Array.from({ length: 9 }, (_, index) => `P3-D${index + 1}`).every((id) => projectLog.includes(id))],
  ['never and route fail-closed rules are explicit', () => projectLog.includes('`never` rejects automatically inherited successors') && projectLog.includes('`TEMPORAL_ROUTE_UNAVAILABLE`')],
]);
step('B2', 'inspect adoption registry and backlinks', [
  ['registry maps exactly nine core-owned decisions', () => adoption.projectDecision === 'D10' && adoption.adoptions.length === 9 && adoption.adoptions.every((entry) => entry.owner === 'core')],
  ['registry includes never and route constraints', () => adoption.adoptions.find((entry) => entry.id === 'P3-D6')?.constraints.includes('never-rejected-before-persistence') && adoption.adoptions.find((entry) => entry.id === 'P3-D9')?.constraints.includes('route-complete-or-fail-closed')],
  ['register and todo link to adopted D10', () => register.includes('#d10--phase-3-temporal-correctness-is-generic-bitemporal-and-fail-closed') && /^- \[x\] \*\*P3-01/m.test(todo)],
]);
step('N1', 'reject claims that unresolved operations are adopted runtime', [
  ['open questions remain named in decision and registry', () => projectLog.includes('Open questions retained') && adoption.openOperationalQuestions.length === 3],
  ['decision retains pending runtime boundary', () => projectLog.includes('Runtime capability remains pending')],
]);

let success = true;
console.log('\nStep summary:');
for (const result of steps) { console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.checks.map((check) => `${check.passed ? 'PASS' : 'FAIL'} ${check.label}`).join('; ')}`); success &&= result.passed; }
console.log('\nInvariant proof summary:');
for (const [id, required] of Object.entries(INVARIANTS)) { const proven = required.every((stepId) => steps.find((step) => step.id === stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${required.join(', ')}]`); success &&= proven; }
console.log(`\nAudit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);

function step(id, title, checks) {
  console.log(`\nSTEP ${id}: ${title}`);
  const outcomes = checks.map(([label, test]) => { let passed = false; try { passed = Boolean(test()); } catch { /* failed assertion */ } console.log(`ASSERTION ${passed ? 'PASS' : 'FAIL'}: ${label}`); return { label, passed }; });
  steps.push({ id, checks: outcomes, passed: outcomes.every((check) => check.passed) });
}