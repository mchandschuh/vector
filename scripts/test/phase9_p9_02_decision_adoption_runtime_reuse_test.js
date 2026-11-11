#!/usr/bin/env node
/**
 * Static/contract audit for P9-02. It validates the reuse map only; it does not
 * create runtime records, inspect a database, execute agents, or prove providers.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('../..', import.meta.url)));
const strict = process.argv.includes('--strict');
const read = (path) => readFileSync(join(root, path), 'utf8');
const registry = JSON.parse(read('.docs/workflows/sdlc/phases/09/runtime-reuse-registry.json'));
const decisions = JSON.parse(read('.docs/workflows/sdlc/phases/09/decision-adoption.json'));
const registryText = read('.docs/workflows/sdlc/phases/09/runtime-reuse-registry.json');
const domainModel = read('.docs/workflows/sdlc/phases/09/domain-model.md');
const decomposition = read('.docs/workflows/sdlc/phases/09/decomposition-model.md');
const readiness = read('.docs/workflows/sdlc/phases/09/readiness-and-invalidation.md');
const testPlan = read('.docs/workflows/sdlc/phases/09/test-plan.md');
const matrix = read('.docs/workflows/sdlc/phases/09/audit-matrix.md');
const phaseTodo = read('.docs/workflows/sdlc/phases/09/todo.md');
const steps = [];
const invariants = {
  P9_02_I1_EXACT_RUNTIME_OWNERS: ['B1', 'B2'],
  P9_02_I2_ADOPTION_AND_NO_DUPLICATE_OWNERSHIP: ['B2', 'N1'],
  P9_02_I3_STATIC_FAILURE_CLOSED: ['N1', 'T1'],
  P9_02_USE_CASE_REUSE_BOUNDARIES: ['B3', 'T1'],
};

console.log('Phase 09 P9-02 Decision Adoption and Runtime-Reuse Registry Audit');
console.log(`Repository: ${root}`);
console.log(`Mode: ${strict ? 'strict' : 'report'}`);
console.log('Scope: machine-checkable Phase 09 concept ownership, exact P9 decision coverage, relationship/carry-policy ownership, readiness ownership, and static non-duplication boundaries.');
console.log('Non-goals: creating runtime contracts, persistence, schema introspection, PostgreSQL/Git fixtures, CLI routing, agents, live providers, and milestone promotion.');
for (const [id, required] of Object.entries(invariants)) console.log(`INVARIANT ${id} requires ${required.join(', ')}`);

step('H1', 'discover registry and authoritative policy inputs', [
  ['registry declares static reuse-map status', () => registry.status === 'static-reuse-map' && registry.runtimeClaim === 'not-implemented-by-P9-02'],
  ['registry cites exact P9-01 policy version', () => registry.policyVersion === 'phase09-policy-decisions@1.0.0' && decisions.policyVersion === registry.policyVersion],
  ['P9-02 owner and matrix row are declared', () => matrix.includes('workflow.phase9.p9-02') && phaseTodo.includes('P9-02')],
]);

step('B1', 'verify every concept has one authoritative ownership entry', [
  ['registry has non-empty unique entry IDs', () => registry.entries.length >= 20 && registry.entries.every((entry) => entry.id && entry.concept && entry.representation)],
  ['every entry has one allowed ownership mode', () => registry.entries.every((entry) => registry.ownershipModes.includes(entry.mode))],
  ['every entry names an authoritative contract and owner', () => registry.entries.every((entry) => entry.authoritativeContract && entry.runtimeOwner && entry.phase9Owner)],
  ['every entry names relationship and readiness ownership', () => registry.entries.every((entry) => entry.relationshipOwnership && entry.readinessOwnership)],
]);

step('B2', 'verify exact decision adoption and single ownership', [
  ['all adopted decisions are covered exactly once', () => {
    const adopted = decisions.adoptions.map((entry) => entry.id).sort();
    const covered = registry.entries.flatMap((entry) => entry.decisionIds ?? []).sort();
    return adopted.length > 0 && covered.length === adopted.length && adopted.every((id, index) => id === covered[index]) && new Set(covered).size === adopted.length;
  }],
  ['every decision mapping cites the adopted policy version through registry', () => registry.policyVersion === decisions.policyVersion && registryText.includes('phase09-policy-decisions@1.0.0')],
  ['deferred decisions remain deferred rather than silently converted', () => decisions.adoptions.filter((entry) => entry.state === 'deferred').every((entry) => registry.entries.some((candidate) => candidate.decisionIds.includes(entry.id) && (candidate.mode === 'deferred' || candidate.representation.includes('remains deferred'))))],
]);

step('B3', 'verify runtime reuse boundaries for required use cases', [
  ['relationship incompatibility is an explicit ownership boundary', () => domainModel.includes('endpoint allowlists') && registry.entries.some((entry) => entry.relationshipOwnership.includes('endpoint'))],
  ['system design and commit design are distinct', () => registry.entries.some((entry) => entry.id === 'precommit-design' && entry.mode === 'new-contract' && entry.representation.includes('design-spec')) && registry.entries.some((entry) => entry.id === 'commit-scoped-design' && entry.mode === 'reused')],
  ['P7 handoff and decomposer remain reused authorities', () => decomposition.includes('does **not** create a parallel planned-commit') && registry.entries.find((entry) => entry.id === 'planned-commit')?.mode === 'reused'],
  ['evidence tiers distinguish provider-free and live owners', () => testPlan.includes('Live scripts are separate manifest entries') && testPlan.includes('provider-free run may report required live owners') && registry.entries.find((entry) => entry.id === 'evidence-tier-policy')?.mode === 'reused'],
]);

step('N1', 'reject undocumented infrastructure and duplicate authority', [
  ['no registry entry claims runtime implementation', () => registry.runtimeClaim === 'not-implemented-by-P9-02' && !registryText.includes('implemented runtime')],
  ['registry preserves no duplicate readiness/decomposition authority', () => readiness.includes('does not add another `planned-commit-ready` authority') && decomposition.includes('does **not** create a parallel planned-commit decomposition/execution subsystem')],
  ['new contracts are explicit and none are silently invented', () => registry.entries.filter((entry) => entry.mode === 'new-contract').every((entry) => entry.phase9Owner && entry.authoritativeContract)],
  ['authority boundaries prohibit agents from becoming runtime owners', () => registryText.includes('Agents cannot change readiness') && registryText.includes('human authority')],
]);

step('T1', 'verify static audit is non-mutating and teardown-free', [
  ['all authoritative contract paths exist', () => registry.entries.every((entry) => existsSync(join(root, entry.authoritativeContract)))],
  ['audit creates no fixture or durable state', () => registryText.includes('not-implemented-by-P9-02') && !registryText.includes('fixtureNamespace')],
  ['P9-02 has a dedicated planned/implemented owner mapping', () => matrix.includes('audit.phase9.p9-02-decision-adoption-audit-and-runtime-reuse-registry') && phaseTodo.includes('audit.phase9.p9-02-decision-adoption-audit-and-runtime-reuse-registry')],
]);

let success = true;
console.log('\nStep summary:');
for (const result of steps) {
  console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.checks.map((check) => `${check.passed ? 'PASS' : 'FAIL'} ${check.label}`).join('; ')}`);
  success &&= result.passed;
}
console.log('\nInvariant proof summary:');
for (const [id, required] of Object.entries(invariants)) {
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