#!/usr/bin/env node
/** Static adoption audit: records the Phase 4 baseline but does not claim runtime support. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const strict = process.argv.includes('--strict');
const read = (path) => readFileSync(join(root, path), 'utf8');
const projectLog = read('.docs/decisions.md');
const register = read('.docs/workflows/sdlc/phases/04/decisions.md');
const todo = read('.docs/workflows/sdlc/phases/04/todo.md');
const adoption = JSON.parse(read('.docs/workflows/sdlc/phases/04/decision-adoption.json'));
const steps = [];
const INVARIANTS = {
  PHASE4_DECISIONS_ARE_PROJECT_ADOPTED: ['B1', 'B2'],
  PHASE4_ADOPTION_PRESERVES_QUALIFIED_REF_POLICY_AND_DISCLOSURE_RULES: ['B1', 'B2'],
  PHASE4_OPEN_QUESTIONS_ARE_NOT_PRETENDED_RUNTIME: ['B1', 'N1'],
};

console.log('Phase 4 Decision Adoption Audit');
console.log(`Repository: ${root}`);
console.log(`Mode: ${strict ? 'strict' : 'report'}`);
console.log('Scope: decision adoption metadata only; cross-repository runtime capability is not proven.');
for (const [id, required] of Object.entries(INVARIANTS)) console.log(`INVARIANT ${id} requires ${required.join(', ')}`);
step('B1', 'inspect adopted project decision', [
  ['D11 adopted heading exists', () => projectLog.includes('## D11 — Phase 4 cross-repository operation is qualified, policy-gated, and disclosure-safe') && projectLog.includes('- **Status:** Adopted')],
  ['all decision IDs are explicitly adopted', () => Array.from({ length: 6 }, (_, index) => `P4-D${index + 1}`).every((id) => projectLog.includes(id))],
  ['qualified-reference rule is explicit', () => projectLog.includes('always a `QualifiedLogicalRef`') && projectLog.includes('never resolved across a namespace')],
  ['policy-evaluation rule is explicit', () => projectLog.includes('`CrossNamespacePolicy` evaluation seam') && projectLog.includes('No module-specific branch exists in the core evaluation seam')],
  ['disclosure rule is explicit', () => projectLog.includes('structured "denied" status') && projectLog.includes('structured "unavailable" status')],
]);
step('B2', 'inspect adoption registry and backlinks', [
  ['registry maps exactly six core-owned decisions', () => adoption.projectDecision === 'D11' && adoption.adoptions.length === 6 && adoption.adoptions.every((entry) => entry.owner === 'core')],
  ['registry includes qualified-ref and disclosure constraints', () => adoption.adoptions.find((entry) => entry.id === 'P4-D1')?.constraints.includes('qualified-ref-only') && adoption.adoptions.find((entry) => entry.id === 'P4-D5')?.constraints.includes('denied-unavailable-distinct')],
  ['registry includes assertion-only and no-automatic-merge constraints', () => adoption.adoptions.find((entry) => entry.id === 'P4-D3')?.constraints.includes('assertion-only') && adoption.adoptions.find((entry) => entry.id === 'P4-D6')?.constraints.includes('no-automatic-merge')],
  ['register and todo link to adopted D11', () => register.includes('#d11--phase-4-cross-repository-operation-is-qualified-policy-gated-and-disclosure-safe') && /^- \[x\] \*\*P4-01/m.test(todo)],
]);
step('N1', 'reject claims that unresolved operations are adopted runtime', [
  ['open questions remain named in decision and registry', () => projectLog.includes('Open questions retained') && adoption.openOperationalQuestions.length === 4],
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
