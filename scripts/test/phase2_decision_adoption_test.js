#!/usr/bin/env node
/**
 * Static, documentation-only audit for Phase 2 decision adoption.
 * It deliberately does not prove any pending Phase 2 runtime capability.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const strict = process.argv.includes('--strict');
const results = new Map();
const INVARIANTS = {
  PHASE2_DECISIONS_ARE_PROJECT_ADOPTED: {
    description: 'The project decision log adopts all six boundaries named by Phase 2 todo item 0.1.',
    requiredEvidence: ['H1', 'B1'],
  },
  PHASE2_ADOPTION_DOES_NOT_PRETEND_RUNTIME_EXISTS: {
    description: 'The adopted decision identifies pending contracts and excludes automatic proof inference without claiming pending services are implemented.',
    requiredEvidence: ['B1', 'N1'],
  },
  PHASE2_DETAILED_REGISTER_AND_TODO_LINK_TO_ADOPTION: {
    description: 'The detailed Phase 2 decision register and owning todo link to the same adopted project decision.',
    requiredEvidence: ['B2', 'B3'],
  },
};

const documents = {
  projectLog: read('.docs/decisions.md'),
  phaseRegister: read('.docs/workflows/sdlc/phases/02/decisions.md'),
  phaseTodo: read('.docs/workflows/sdlc/phases/02/todo.md'),
};

console.log('Phase 2 Decision Adoption Audit');
console.log(`Repository: ${root}`);
console.log(`Mode: ${strict ? 'strict' : 'report'}`);
console.log('Scope: static decision-adoption documentation only.');
console.log('Non-goals: assertion storage, mutation plans, snapshot capture, command routing, module loading, and persistence runtime integration.');
console.log('Invariant catalog:');
for (const [id, invariant] of Object.entries(INVARIANTS)) console.log(`- ${id}: ${invariant.description} [${invariant.requiredEvidence.join(', ')}]`);

runStep({
  id: 'H1',
  title: 'inspect the public Phase 2 item 0.1 contract',
  purpose: 'Discovery evidence that the owner todo requires an adopted decision.',
  proves: ['PHASE2_DECISIONS_ARE_PROJECT_ADOPTED'],
  checks: [
    ['item 0.1 is checked complete', () => /^- \[x\] \*\*Blocking — adopt Phase 2 architecture decisions\./m.test(documents.phaseTodo)],
    ['item 0.1 names D9 adoption', () => documents.phaseTodo.includes('[D9](../../../../decisions.md#d9--phase-2-evidence-is-exact-append-only-and-module-owned)')],
  ],
});
runStep({
  id: 'B1',
  title: 'inspect adopted project decision boundaries',
  purpose: 'Positive evidence for the full adopted architecture boundary.',
  proves: ['PHASE2_DECISIONS_ARE_PROJECT_ADOPTED', 'PHASE2_ADOPTION_DOES_NOT_PRETEND_RUNTIME_EXISTS'],
  checks: [
    ['D9 heading and adopted status exist', () => documents.projectLog.includes('## D9 — Phase 2 evidence is exact, append-only, and module-owned') && documents.projectLog.includes('- **Status:** Adopted')],
    ['append-only lifecycle is explicit', () => documents.projectLog.includes('immutable, append-only `active`')],
    ['exact applicability state set is explicit', () => ['`eligible`', '`associated`', '`stale`', '`inapplicable`', '`unverifiable`'].every((state) => documents.projectLog.includes(state))],
    ['single repository boundary is explicit', () => documents.projectLog.includes('exactly one repository')],
    ['core-owned atomic plan boundary is explicit', () => documents.projectLog.includes('modules and commands receive neither a\n     transaction nor a repository')],
    ['authority and collection boundaries are explicit', () => documents.projectLog.includes('Agent or service authority cannot') && documents.projectLog.includes('raw\n     environment dumps and secrets are denied')],
  ],
});
runStep({
  id: 'B2',
  title: 'inspect detailed Phase 2 register backlink',
  purpose: 'Positive consistency evidence for the detailed design source.',
  proves: ['PHASE2_DETAILED_REGISTER_AND_TODO_LINK_TO_ADOPTION'],
  checks: [
    ['register identifies D9 as adopted', () => documents.phaseRegister.includes('were adopted by [D9](../../../../decisions.md#d9--phase-2-evidence-is-exact-append-only-and-module-owned)')],
    ['register preserves pending-contract boundary', () => documents.phaseRegister.includes('contracts remain pending until their corresponding Phase 2\ntodo item is implemented')],
  ],
});
runStep({
  id: 'B3',
  title: 'inspect owning todo adoption receipt',
  purpose: 'Positive traceability evidence for the long-lived owner item.',
  proves: ['PHASE2_DETAILED_REGISTER_AND_TODO_LINK_TO_ADOPTION'],
  checks: [
    ['todo states all required decision topics', () => ['assertion lifecycle boundary', 'single-repository snapshot scope', 'evidence applicability states', 'atomic module-plan boundary', 'actor authority', 'no automatic proof inference'].every((topic) => documents.phaseTodo.includes(topic))],
  ],
});
runStep({
  id: 'N1',
  title: 'reject an automatic-proof interpretation',
  purpose: 'Negative control for proof overgeneralization.',
  proves: ['PHASE2_ADOPTION_DOES_NOT_PRETEND_RUNTIME_EXISTS'],
  checks: [
    ['D9 forbids automatic proof anchors', () => documents.projectLog.includes('can infer a proof assertion')],
    ['D9 identifies contracts as pending', () => documents.projectLog.includes('core assertion/plan contracts (pending)') && documents.projectLog.includes('persistence/command schemas (pending)')],
  ],
});

let success = true;
console.log('\nStep summary:');
for (const result of results.values()) {
  console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.title} | ${result.checks.map((check) => `${check.passed ? 'PASS' : 'FAIL'} ${check.label}`).join('; ')}`);
  success &&= result.passed;
}
console.log('\nInvariant proof summary:');
for (const [id, invariant] of Object.entries(INVARIANTS)) {
  const proven = invariant.requiredEvidence.every((stepId) => results.get(stepId)?.passed);
  console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.requiredEvidence.join(', ')}]`);
  success &&= proven;
}
console.log(`\nAudit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);

function read(relativePath) {
  const absolutePath = join(root, relativePath);
  const content = readFileSync(absolutePath, 'utf8');
  console.log(`DOCUMENT ${relativePath}`);
  return content;
}

function runStep({ id, title, purpose, proves, checks }) {
  console.log(`\nSTEP ${id}: ${title}`);
  console.log(`Purpose: ${purpose}`);
  console.log(`Proves: ${proves.join(', ')}`);
  console.log('User-facing command: static Phase 2 decision documentation inspection');
  console.log(`Process invocation: node scripts/test/phase2_decision_adoption_test.js${strict ? ' --strict' : ''}`);
  const outcomes = checks.map(([label, test]) => {
    let passed = false;
    try { passed = Boolean(test()); } catch { passed = false; }
    console.log(`ASSERTION ${passed ? 'PASS' : 'FAIL'}: ${label}`);
    return { label, passed };
  });
  results.set(id, { id, title, checks: outcomes, passed: outcomes.every((check) => check.passed) });
}