#!/usr/bin/env node
/**
 * Static/contract audit for P9-01. This proves policy metadata and authority
 * boundaries only; it does not prove Phase 09 runtime, persistence, or agents.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('../..', import.meta.url)));
const strict = process.argv.includes('--strict');
const read = (path) => readFileSync(join(root, path), 'utf8');
const decisionsText = read('.docs/workflows/sdlc/phases/09/decisions.md');
const planningText = read('.docs/workflows/sdlc/phases/09/planning.md');
const adoption = JSON.parse(read('.docs/workflows/sdlc/phases/09/decision-adoption.json'));
const matrixText = read('.docs/workflows/sdlc/phases/09/audit-matrix.md');
const phaseTodoText = read('.docs/workflows/sdlc/phases/09/todo.md');
const acceptedPolicyVersions = new Set(adoption.acceptedPolicyVersions ?? [adoption.policyVersion]);
const steps = [];
const invariantRequirements = {
  P9_01_I1_EXACT_DISPOSITIONS: ['B1'],
  P9_01_I2_AUTHORITY_AND_VERSION: ['B2'],
  P9_01_I3_REPOSITORY_SCOPE_IS_CONSISTENT: ['N1'],
  P9_01_USE_CASE_BOUNDARIES_AND_NON_GOALS: ['H1', 'T1'],
};

console.log('Phase 09 P9-01 Close Policy Decisions Audit');
console.log(`Repository: ${root}`);
console.log(`Mode: ${strict ? 'strict' : 'report'}`);
console.log('Scope: exact Phase 09 policy dispositions, authority/version metadata, repository-scope boundary, and static audit ownership.');
console.log('Non-goals: Phase 09 runtime schemas/providers/agents, persistence, CLI routing, PostgreSQL/Git fixtures, live providers, and milestone promotion.');
for (const [id, required] of Object.entries(invariantRequirements)) console.log(`INVARIANT ${id} requires ${required.join(', ')}`);

step('H1', 'discover the closed policy contract and owner mapping', [
  ['register declares closed policy status', () => adoption.status === 'closed-policy-register' && adoption.policyVersion === 'phase09-policy-decisions@1.0.0'],
  ['authoritative register and P9-01 owner are named', () => adoption.authoritativeDocument.endsWith('/decisions.md') && matrixText.includes('workflow.phase9.p9-01') && phaseTodoText.includes('P9-01')],
  ['register preserves explicit runtime non-goals', () => decisionsText.includes('downstream runtime consumer has been implemented') && decisionsText.includes('P9-01 adds no Phase 09 schema')],
]);

step('B1', 'verify every policy question has one explicit disposition', [
  ['all declared decisions are unique and non-empty', () => adoption.adoptions.length > 0 && new Set(adoption.adoptions.map((entry) => entry.id)).size === adoption.adoptions.length && adoption.adoptions.every((entry) => /^P9-D\d+$/.test(entry.id))],
  ['every disposition is approved or deferred', () => adoption.adoptions.every((entry) => entry.state === 'approved' || entry.state === 'deferred')],
  ['every register decision has one matching table row', () => adoption.adoptions.every((entry) => decisionsText.includes(`| \`${entry.id}\` |`))],
  ['deferred decisions name a blocker and successor', () => adoption.adoptions.filter((entry) => entry.state === 'deferred').every((entry) => entry.blocker && entry.consumedBy.length > 0)],
]);

step('B2', 'verify approved choices carry exact authority and policy version', [
  ['every adoption records an accepted exact policy version and authority', () => acceptedPolicyVersions.size > 0 && adoption.adoptions.every((entry) => acceptedPolicyVersions.has(entry.policyVersion) && typeof entry.authority === 'string' && entry.authority.length > 0)],
  ['every adoption names downstream consumption', () => adoption.adoptions.every((entry) => Array.isArray(entry.consumedBy) && entry.consumedBy.length > 0)],
  ['approved choices have an explicit boundary', () => adoption.adoptions.filter((entry) => entry.state === 'approved').every((entry) => typeof entry.boundary === 'string' && entry.boundary.length > 0)],
  ['P9-D12 records the exact human-authorized design-spec amendment', () => adoption.acceptedPolicyVersions.includes('phase09-p9-60-design-spec@1.0.0') && adoption.adoptions.find((entry) => entry.id === 'P9-D12')?.amendmentVersion === 'phase09-p9-60-design-spec@1.0.0' && decisionsText.includes('named human/design authority')],
  ['decision register cites the exact policy version', () => decisionsText.includes('phase09-policy-decisions@1.0.0') && decisionsText.includes('Each entry below has exactly one policy disposition')],
]);

step('N1', 'verify repository binding and authority boundaries fail closed', [
  ['repo-less discovery is allowed only as deterministic discovery', () => decisionsText.includes('Deterministic product discovery may precede repository binding') && decisionsText.includes('may not fabricate a repository or agent target')],
  ['Workflow-managed agents require exact repository and branch binding', () => decisionsText.includes('requires exact repository and branch binding') && adoption.adoptions.find((entry) => entry.id === 'P9-D04')?.boundary.includes('generic repo-less Workflow extension is not selected')],
  ['human and execution authority remain reserved', () => decisionsText.includes('Agents cannot answer human questions') && decisionsText.includes('named humans/policies own reserved decisions and acceptance')],
  ['high-impact risk and unclassified states remain fail-closed', () => adoption.adoptions.find((entry) => entry.id === 'P9-D07')?.boundary.includes('unclassified is fail-closed') && decisionsText.includes('high-impact, privacy, and security classifications retain')],
]);

step('T1', 'verify static scope and no promotion/runtime claim', [
  ['provider-free/live evidence separation is retained', () => decisionsText.includes('Provider-free and live-provider evidence are separate') && adoption.liveAgentMilestones.join(',') === 'D,E,F,G'],
  ['P9-01 remains before implementation rows and promotion', () => planningText.includes('P9-01 | Close Phase 09 policy decisions') && !/P9-01.*promoted/i.test(decisionsText)],
  ['audit itself declares no durable fixture or runtime proof', () => decisionsText.includes('P9-01 adds no Phase 09 schema') && adoption.runtimeClaim === 'not-proven-by-P9-01'],
]);

let success = true;
console.log('\nStep summary:');
for (const result of steps) {
  console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.checks.map((check) => `${check.passed ? 'PASS' : 'FAIL'} ${check.label}`).join('; ')}`);
  success &&= result.passed;
}
console.log('\nInvariant proof summary:');
for (const [id, required] of Object.entries(invariantRequirements)) {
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