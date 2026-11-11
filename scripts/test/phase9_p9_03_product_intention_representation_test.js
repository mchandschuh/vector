#!/usr/bin/env node
/** Static/contract audit for P9-03 product-intention representation reconciliation. */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('../..', import.meta.url)));
const strict = process.argv.includes('--strict');
const read = (path) => readFileSync(join(root, path), 'utf8');
const decisions = JSON.parse(read('.docs/workflows/sdlc/phases/09/decision-adoption.json'));
const reuse = JSON.parse(read('.docs/workflows/sdlc/phases/09/runtime-reuse-registry.json'));
const decisionText = read('.docs/workflows/sdlc/phases/09/decisions.md');
const domainText = read('.docs/workflows/sdlc/phases/09/domain-model.md');
const p8Step = read('.docs/workflows/sdlc/phases/08/steps/P8-02-bounded-command-provenance-and-intake.md');
const intakeSource = read('modules/sdlc/src/BoundedIntakeCommands.mjs');
const changeSchema = JSON.parse(read('modules/sdlc/schemas/definitions/records/sdlc-record-change-request.definition.json'));
const featureSchema = JSON.parse(read('modules/sdlc/schemas/definitions/records/sdlc-record-feature.definition.json'));
const matrix = read('.docs/workflows/sdlc/phases/09/audit-matrix.md');
const phaseTodo = read('.docs/workflows/sdlc/phases/09/todo.md');
const steps = [];
const invariants = {
  P9_03_I1_ONE_SELECTED_PATTERN: ['B1'],
  P9_03_I2_RAW_SOURCE_SEPARATE: ['B2'],
  P9_03_I3_EXISTING_SEMANTICS_PRESERVED: ['N1'],
  P9_03_USE_CASE_BOUNDARIES: ['B2', 'N1', 'T1'],
};

console.log('Phase 09 P9-03 Product-Intention Representation Audit');
console.log(`Repository: ${root}`);
console.log(`Mode: ${strict ? 'strict' : 'report'}`);
console.log('Scope: one selected durable raw-intention provenance pattern, exact source/idempotency preservation, semantic non-broadening, repo-less discovery, and static owner wiring.');
console.log('Non-goals: requirements/criteria derivation, product-boundary lifecycle, intake canonicalization, new schema/migration, Workflow/agent execution, and live providers.');
for (const [id, required] of Object.entries(invariants)) console.log(`INVARIANT ${id} requires ${required.join(', ')}`);

step('H1', 'discover the selected policy and source contract', [
  ['P9-D02 is approved with exact policy version', () => {
    const entry = decisions.adoptions.find((candidate) => candidate.id === 'P9-D02');
    return entry?.state === 'approved' && entry.policyVersion === 'phase09-policy-decisions@1.0.0' && entry.boundary.includes('existing P8 exact raw-command/source-provenance pattern');
  }],
  ['P9-03 owner and audit mapping are declared', () => matrix.includes('workflow.phase9.p9-03') && phaseTodo.includes('audit.phase9.p9-03-product-intention-representation-reconciliation')],
  ['existing P8 exact source pattern is authoritative', () => p8Step.includes('exact originating human command') && p8Step.includes('idempotency and correlation') && p8Step.includes('never infers product boundary')],
]);

step('B1', 'verify exactly one selected durable pattern', [
  ['one registry entry owns P9-D02', () => {
    const owners = reuse.entries.filter((entry) => entry.decisionIds.includes('P9-D02'));
    return owners.length === 1 && owners[0].mode === 'reused' && owners[0].phase9Owner === 'P9-03';
  }],
  ['selected representation does not add a competing product-idea type', () => !reuse.entries.some((entry) => /product-idea/i.test(entry.representation)) && !existsSync(join(root, 'modules/sdlc/schemas/definitions/records/sdlc-record-product-idea.definition.json'))],
  ['selected pattern is tied to the bounded intake implementation', () => reuse.entries.find((entry) => entry.decisionIds.includes('P9-D02'))?.authoritativeContract.endsWith('P8-02-bounded-command-provenance-and-intake.md') && intakeSource.includes('sourceIdempotencyKey')],
]);

step('B2', 'verify raw source and provenance remain separate from interpretation', [
  ['raw command text and human source are explicit', () => intakeSource.includes("required: ['text', 'source']") && intakeSource.includes('Exact originating human command and actor provenance')],
  ['idempotency and correlation are explicit', () => intakeSource.includes('sourceIdempotencyKey') && intakeSource.includes('correlationId') && p8Step.includes('Identical replay is `unchanged`')],
  ['later boundary/requirements remain separate successors', () => domainText.includes('source idea') && domainText.includes('product boundary') && domainText.includes('requirements + criteria') && decisionText.includes('raw human source/idempotency separately')],
  ['repo-less deterministic discovery is retained', () => decisionText.includes('Deterministic product discovery may precede repository binding') && decisionText.includes('may not fabricate a repository or agent target')],
]);

step('N1', 'reject incompatible existing-schema broadening and agent authority', [
  ['change-request keeps bounded established kinds/statuses', () => changeSchema.payload.targetLogicalType === 'change-request' && changeSchema.payload.jsonSchema.properties.payload.properties.kind.enum.includes('feature') && changeSchema.payload.jsonSchema.properties.payload.properties.status.enum.includes('open')],
  ['feature remains a distinct existing logical type', () => featureSchema.payload.targetLogicalType === 'feature' && decisionText.includes('do not broaden `change-request` or `feature`')],
  ['requirements and acceptance are not derived here', () => decisionText.includes('do not infer normalized truth from prose') && !intakeSource.includes('acceptance criteria from text')],
  ['Workflow/agent execution remains excluded', () => p8Step.includes('does not register/queue a clarification-author target') && decisions.adoptions.find((entry) => entry.id === 'P9-D04')?.boundary.includes('exact repository and branch binding')],
]);

step('T1', 'verify static scope and no new durable artifact', [
  ['audit has no fixture or persistence operation', () => {
    const selected = reuse.entries.find((entry) => entry.decisionIds.includes('P9-D02'));
    return selected?.mode === 'reused' && !selected.representation.includes('product-idea') && !existsSync(join(root, 'modules/sdlc/schemas/definitions/records/sdlc-record-product-idea.definition.json'));
  }],
  ['selected source contract exists', () => existsSync(join(root, '.docs/workflows/sdlc/phases/08/steps/P8-02-bounded-command-provenance-and-intake.md'))],
  ['P9-03 remains before P9-04 and no promotion claim exists', () => phaseTodo.includes('P9-03') && phaseTodo.includes('P9-04') && !/P9-03.*promoted/i.test(decisionText)],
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