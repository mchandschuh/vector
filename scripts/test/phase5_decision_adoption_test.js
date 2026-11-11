#!/usr/bin/env node
/** Static adoption audit: records the Phase 5 baseline but does not claim runtime support. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const strict = process.argv.includes('--strict');
const read = (path) => readFileSync(join(root, path), 'utf8');
const projectLog = read('.docs/decisions.md');
const register = read('.docs/workflows/sdlc/phases/05/decisions.md');
const todo = read('.docs/workflows/sdlc/phases/05/todo.md');
const adoption = JSON.parse(read('.docs/workflows/sdlc/phases/05/decision-adoption.json'));
const steps = [];
const INVARIANTS = {
  PHASE5_DECISIONS_ARE_PROJECT_ADOPTED: ['B1', 'B2'],
  PHASE5_ADOPTION_ENFORCES_MANDATORY_EMBEDDING_QUEUE_RETRY_AND_CONCURRENCY: ['B1', 'B2'],
  PHASE5_RETRIEVAL_SAFETY_REUSES_PHASE_04_SEAM: ['B1', 'B2'],
  PHASE5_OPEN_QUESTIONS_ARE_NOT_PRETENDED_RUNTIME: ['B1', 'N1'],
};

console.log('Phase 5 Decision Adoption Audit');

step('B1', 'inspect adopted project decision', [
  ['D12 adopted heading exists', () => projectLog.includes('## D12 — Phase 5 embedding and retrieval are mandatory, queued, retry-bounded, and authorization-safe') && projectLog.includes('- **Status:** Adopted')],
  ['all decision IDs are explicitly adopted', () => Array.from({ length: 8 }, (_, index) => `P5-D${index + 1}`).every((id) => projectLog.includes(id))],
  ['mandatory-embedding rule is explicit', () => projectLog.includes('record_kind ∈ {user, imported}') && projectLog.includes('bounded') && projectLog.includes('terminal') && projectLog.includes('failed')],
  ['whole-record embedding-text rule is explicit', () => ['content', 'payload', 'title', 'summary', 'tags'].every((field) => projectLog.includes(field)) && projectLog.includes('metadata') && projectLog.includes('excluded')],
  ['generic queue + no module DDL rule is explicit', () => projectLog.includes('generic embedding-queue table') && projectLog.includes('module-owned')],
  ['bounded retry rule is explicit', () => projectLog.includes('exponential') && projectLog.includes('backoff') && projectLog.includes('terminal') && projectLog.includes('requeue')],
  ['concurrent-worker safety rule is explicit', () => projectLog.includes('SKIP LOCKED')],
  ['provider/model change rule is explicit', () => projectLog.includes('re-queues every eligible') && projectLog.includes('rolling')],
  ['derived-document accelerator-not-proof rule is explicit', () => projectLog.includes('derived retrieval document') && projectLog.includes('sourceAssertionIds') && projectLog.includes('never treated as proof')],
  ['retrieval-safety reuses Phase 04 seam rule is explicit', () => projectLog.includes('CrossNamespacePolicy.canTraverse') && projectLog.includes('second, independently implemented')],
]);

console.log(`Repository: ${root}`);
console.log(`Mode: ${strict ? 'strict' : 'report'}`);

step('B2', 'inspect adoption registry and backlinks', [
  ['registry maps exactly eight core-owned decisions', () => adoption.projectDecision === 'D12' && adoption.adoptions.length === 8 && adoption.adoptions.every((entry) => entry.owner === 'core')],
  ['registry includes mandatory-embedding and no-module-ddl constraints', () => adoption.adoptions.find((entry) => entry.id === 'P5-D1')?.constraints.includes('mandatory-embedding-lifecycle') && adoption.adoptions.find((entry) => entry.id === 'P5-D3')?.constraints.includes('no-module-ddl')],
  ['registry includes bounded-retry and concurrency constraints', () => adoption.adoptions.find((entry) => entry.id === 'P5-D4')?.constraints.includes('bounded-exponential-backoff') && adoption.adoptions.find((entry) => entry.id === 'P5-D4')?.constraints.includes('terminal-failed-state') && adoption.adoptions.find((entry) => entry.id === 'P5-D5')?.constraints.includes('row-claim-skip-locked')],
  ['registry includes retrieval-safety reuse constraint', () => adoption.adoptions.find((entry) => entry.id === 'P5-D8')?.constraints.includes('reuse-cross-namespace-policy') && adoption.adoptions.find((entry) => entry.id === 'P5-D8')?.constraints.includes('no-second-authorization-implementation')],
  ['register and todo link to adopted D12', () => register.includes('#d12--phase-5-embedding-and-retrieval-are-mandatory-queued-retry-bounded-and-authorization-safe') && /^- \[[ x]\] \*\*P5A-01/m.test(todo)],
]);
step('N1', 'reject claims that unresolved operations are adopted runtime', [
  ['open questions remain named in decision and registry', () => projectLog.includes('Open questions retained') && adoption.openOperationalQuestions.length === 3],
  ['open questions cover P5-D2 extension point, P5B-06 scope, P5-D4 backoff', () => adoption.openOperationalQuestions.includes('p5-d2-module-field-selection-extension-point') && adoption.openOperationalQuestions.includes('p5b-06-hybrid-reranking-beyond-rrf-scope') && adoption.openOperationalQuestions.includes('p5-d4-exact-backoff-schedule-constants') && projectLog.includes('extension point') && projectLog.includes('P5B-06') && projectLog.includes('base delay') && projectLog.includes('multiplier') && projectLog.includes('max attempts')],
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

console.log('Scope: decision adoption metadata only; Phase 5 embedding/queue/retrieval runtime capability is not proven.');
for (const [id, required] of Object.entries(INVARIANTS)) console.log(`INVARIANT ${id} requires ${required.join(', ')}`);
