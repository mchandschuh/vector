#!/usr/bin/env node
/** Static adoption audit: records the Phase 06 baseline without claiming runtime support. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const strict = process.argv.includes('--strict');
const read = (path) => readFileSync(join(root, path), 'utf8');
const projectLog = read('.docs/decisions.md');
const register = read('.docs/workflows/sdlc/phases/06/decisions.md');
const todo = read('.docs/workflows/sdlc/phases/06/todo.md');
const adoption = JSON.parse(read('.docs/workflows/sdlc/phases/06/decision-adoption.json'));
const steps = [];
const INVARIANTS = {
  PHASE6_DECISIONS_ARE_PROJECT_ADOPTED: ['B1', 'B2'],
  PHASE6_POLICY_AND_INFERENCE_CANNOT_BYPASS_HARD_GATES: ['B1', 'B2'],
  PHASE6_RUNNER_CAPTURE_PRESERVES_PHASE2_EVIDENCE_BOUNDARY: ['B1', 'B2'],
  PHASE6_ADOPTION_DOES_NOT_PRETEND_RUNTIME_EXISTS: ['B1', 'N1'],
};

console.log('Phase 06 Decision Adoption Audit');
console.log(`Repository: ${root}`);
console.log(`Mode: ${strict ? 'strict' : 'report'}`);

step('B1', 'inspect adopted project decision', [
  ['D13 adopted heading exists', () => projectLog.includes('## D13 — Phase 06 Workflow/SDLC automatic execution is interlaced, policy-gated, and runner-observed') && projectLog.includes('- **Status:** Adopted')],
  ['all seven decision IDs are explicitly adopted', () => Array.from({ length: 7 }, (_, index) => `P6-D${index + 1}`).every((id) => projectLog.includes(id))],
  ['generic Workflow / SDLC-provider and no-module-DDL boundaries are explicit', () => projectLog.includes('WorkflowTargetProvider') && /public façades only\.\s+No module\s+owns Workflow DDL/.test(projectLog)],
  ['selected policy and hard-gate precedence are explicit', () => projectLog.includes('before any\n     score or inference signal') && projectLog.includes('human approval is not a universal dispatch prerequisite') && projectLog.includes('never grants authority or overrides a hard block')],
  ['final handoff is a compiler rather than an agent', () => /it\s+is not an agent role/.test(projectLog) && projectLog.includes('does not invoke a model') && /does not re-synthesize\s+intent/.test(projectLog)],
  ['runner and agent authority boundary is explicit', () => projectLog.includes('attempt/lease/claim-token-scoped') && projectLog.includes('cannot directly write workflow/Vector storage') && projectLog.includes('self-certify evidence')],
  ['Phase 02 ingestion, repair history, and candidate-complete boundary are explicit', () => projectLog.includes('Phase 02 ingestion with source idempotency') && projectLog.includes('candidate `N+1`') && projectLog.includes('candidate completion\n     requires durable independently captured receipts')],
]);

step('B2', 'inspect adoption registry and backlinks', [
  ['registry maps exactly seven adopted decisions to allowed owners', () => adoption.projectDecision === 'D13' && adoption.adoptions.length === 7 && adoption.adoptions.every((entry) => ['workflow-core', 'sdlc', 'runner', 'phase02'].includes(entry.owner))],
  ['registry retains generic persistence and provider boundaries', () => adoption.adoptions.find((entry) => entry.id === 'P6-D1')?.constraints.includes('no-module-ddl') && adoption.adoptions.find((entry) => entry.id === 'P6-D4')?.constraints.includes('postgres-authoritative')],
  ['registry retains policy/inference limits', () => adoption.adoptions.find((entry) => entry.id === 'P6-D2')?.constraints.includes('hard-gates-first') && adoption.adoptions.find((entry) => entry.id === 'P6-D2')?.constraints.includes('attributed-inference-not-authority') && adoption.adoptions.find((entry) => entry.id === 'P6-D2')?.constraints.includes('no-universal-human-approval')],
  ['registry retains compiler, runner, and Phase 02 evidence limits', () => adoption.adoptions.find((entry) => entry.id === 'P6-D3')?.constraints.includes('compiler-not-agent') && adoption.adoptions.find((entry) => entry.id === 'P6-D5')?.constraints.includes('no-agent-database-authority') && adoption.adoptions.find((entry) => entry.id === 'P6-D6')?.constraints.includes('agent-assertion-not-evidence')],
  ['register and owning todo link to the adoption', () => register.includes('#d13--phase-06-workflowsdlc-automatic-execution-is-interlaced-policy-gated-and-runner-observed') && /^- \[[ x]\] \*\*P6-01/m.test(todo)],
]);

step('N1', 'reject over-broad authority and runtime claims', [
  ['open implementation questions remain explicit', () => adoption.openOperationalQuestions.length === 3 && register.includes('## Open questions retained') && register.includes('transport, authentication') && register.includes('worktree/container') && register.includes('operational-schema normalization')],
  ['no universal-human-approval claim is present', () => !projectLog.includes('human approval is required for every dispatch') && !register.includes('human approval is required for every dispatch')],
  ['agent cannot become compiler, evidence, or database authority', () => register.includes('not an agent role') && register.includes('never becomes evidence') && register.includes('no raw\nPostgreSQL credentials')],
  ['decision explicitly retains pending runtime boundary', () => projectLog.includes('Runtime capability remains pending its owning\n  Phase 06 item') && register.includes('No Phase 06 runtime\ncapability is available')],
]);

let success = true;
console.log('\nStep summary:');
for (const result of steps) {
  console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.checks.map((check) => `${check.passed ? 'PASS' : 'FAIL'} ${check.label}`).join('; ')}`);
  success &&= result.passed;
}
console.log('\nInvariant proof summary:');
for (const [id, required] of Object.entries(INVARIANTS)) {
  const proven = required.every((stepId) => steps.find((step) => step.id === stepId)?.passed);
  console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${required.join(', ')}]`);
  success &&= proven;
}
console.log(`\nAudit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);

function step(id, title, checks) {
  console.log(`\nSTEP ${id}: ${title}`);
  const outcomes = checks.map(([label, test]) => {
    let passed = false;
    try { passed = Boolean(test()); } catch { /* failed assertion */ }
    console.log(`ASSERTION ${passed ? 'PASS' : 'FAIL'}: ${label}`);
    return { label, passed };
  });
  steps.push({ id, checks: outcomes, passed: outcomes.every((check) => check.passed) });
}

console.log('Scope: decision adoption metadata only; Phase 06 Workflow/SDLC runtime capability is not proven.');
for (const [id, required] of Object.entries(INVARIANTS)) console.log(`INVARIANT ${id} requires ${required.join(', ')}`);