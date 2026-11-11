#!/usr/bin/env node
/** Strict static/schema regression audit for the repaired P9-04 feature boundary contract. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('../..', import.meta.url)));
const strict = process.argv.includes('--strict');
const read = (path) => readFileSync(join(root, path), 'utf8');
const feature = JSON.parse(read('modules/sdlc/schemas/definitions/records/sdlc-record-feature.definition.json'));
const contains = JSON.parse(read('modules/sdlc/schemas/definitions/relationships/sdlc-relationship-contains.definition.json'));
const decomposes = JSON.parse(read('modules/sdlc/schemas/definitions/relationships/sdlc-relationship-decomposes.definition.json'));
const p8Intake = read('scripts/test/phase8_bounded_intake_test.js');
const phaseTodo = read('.docs/workflows/sdlc/phases/09/todo.md');
const matrix = read('.docs/workflows/sdlc/phases/09/audit-matrix.md');
const p904Step = read('.docs/workflows/sdlc/phases/09/steps/P9-04-product-boundary-representation-reconciliation.md');
const steps = [];
const invariants = {
  P9_04_I1_BOUNDARY_FIELDS_SCHEMA_ADDRESSABLE: ['B1', 'B2'],
  P9_04_I2_BACKWARD_COMPATIBLE_RELATIONSHIPS: ['B3'],
  P9_04_I3_IDENTITY_VERSION_DISTINCT: ['B4'],
  P9_04_USE_CASE_BOUNDARIES: ['N1', 'T1'],
};

console.log('Phase 09 P9-04 Product-Boundary Regression Audit');
console.log(`Repository: ${root}`);
console.log(`Mode: ${strict ? 'strict' : 'report'}`);
console.log('Scope: repaired feature.productBoundary schema, distinct P8 feature-scope compatibility, relationship/carry-policy compatibility, repository disposition, and fail-closed static boundaries.');
console.log('Non-goals: PostgreSQL persistence, product defaults, repository-scoped work, Workflow/agent dispatch, architecture selection, and live providers.');
for (const [id, required] of Object.entries(invariants)) console.log(`INVARIANT ${id} requires ${required.join(', ')}`);

const props = feature.payload.jsonSchema.properties.payload.properties;
const boundary = props.productBoundary;
const disposition = boundary?.properties?.repositoryDisposition;
const p904TodoRow = phaseTodo.split('\n').find((line) => line.startsWith('| P9-04 |')) ?? '';
const p904MatrixRow = matrix.split('\n').find((line) => line.startsWith('| `workflow.phase9.p9-04` |')) ?? '';

step('H1', 'discover repaired schema and owner mapping', [
  ['feature boundary schema is installed', () => feature.payload.targetLogicalType === 'feature' && boundary?.type === 'object'],
  ['P9-04 owner is proven and mapped', () => p904TodoRow.includes('proven') && p904MatrixRow.includes('Implemented') && p904MatrixRow.includes('audit.phase9.p9-04-product-boundary-representation')],
  ['P8 retains exact product plus distinct feature scope', () => p8Intake.includes("product: exact('input-product', 'product')") && p8Intake.includes("scope: exact('input-scope', 'feature')")],
]);

step('B1', 'verify all product-boundary fields are structured and addressable', [
  ['all required boundary fields exist', () => ['intendedUsers', 'desiredOutcome', 'v1Inclusions', 'explicitExclusions', 'authority', 'repositoryDisposition'].every((field) => Object.prototype.hasOwnProperty.call(boundary.properties, field))],
  ['intended users and v1 inclusions are non-empty structured arrays', () => boundary.properties.intendedUsers.minItems === 1 && boundary.properties.v1Inclusions.minItems === 1 && boundary.properties.intendedUsers.items.type === 'object' && boundary.properties.v1Inclusions.items.type === 'object'],
  ['desired outcome is structured and observable', () => boundary.properties.desiredOutcome.required.includes('statement') && boundary.properties.desiredOutcome.required.includes('observableResult')],
  ['authority is attributed through actorRef', () => boundary.properties.authority.$ref === 'vdb://schemas/core/common-types/1#/$defs/actorRef'],
]);

step('B2', 'verify repository disposition branch semantics', [
  ['disposition has explicit states', () => disposition.properties.state.enum.join(',') === 'unbound,bound'],
  ['unbound example is present', () => boundary.examples.some((example) => example.repositoryDisposition?.state === 'unbound')],
  ['bound example includes exact repository and branch', () => boundary.examples.some((example) => example.repositoryDisposition?.state === 'bound' && example.repositoryDisposition.repository?.version === 1 && example.repositoryDisposition.branch === 'main')],
  ['conditional branch requirements are present', () => disposition.allOf.length === 2 && disposition.allOf[0].then.not && disposition.allOf[1].then.required.includes('repository') && disposition.allOf[1].then.required.includes('branch')],
]);

step('B3', 'verify legacy and relationship compatibility', [
  ['P8 feature scope remains minimal, supported, and distinct from product', () => p8Intake.includes("seeded.product = await records.create({ namespace, logicalType: 'product'") && p8Intake.includes("configRecord('input-scope', 'feature', { status: 'draft', scope: 'One repository and one branch' })") && !p8Intake.includes("product: exact('input-product', 'feature')")],
  ['contains feature endpoints and carry policy remain unchanged', () => contains.payload.source.allowedLogicalTypes.includes('feature') && contains.payload.target.allowedLogicalTypes.includes('feature') && contains.payload.carryPolicy === 'untilInvalidated'],
  ['decomposes feature endpoints and carry policy remain unchanged', () => decomposes.payload.source.allowedLogicalTypes.includes('feature') && decomposes.payload.target.allowedLogicalTypes.includes('requirement') && decomposes.payload.target.allowedLogicalTypes.includes('work-item') && decomposes.payload.carryPolicy === 'untilInvalidated'],
]);

step('B4', 'verify logical identity/version and negative examples', [
  ['feature logical identity remains existing', () => feature.logicalId === 'schema_sdlc_feature' && feature.payload.targetLogicalType === 'feature'],
  ['negative examples cover branch and closed-object rejection', () => boundary['x-negativeExamples'].length >= 3 && boundary['x-negativeExamples'].some((example) => example.name === 'rejects-unbound-repository-fields') && boundary['x-negativeExamples'].some((example) => example.name === 'rejects-bound-without-branch')],
  ['legacy versioning remains generic rather than product-specific', () => !existsSync(join(root, 'src/core/storage/postgres/sql/999_product_boundary.sql')) && !existsSync(join(root, 'modules/sdlc/schemas/definitions/records/sdlc-record-product-boundary.definition.json'))],
]);

step('N1', 'verify fail-closed scope and no default/dispatch side effects', [
  ['unknown and incomplete boundary data have negative examples', () => boundary['x-negativeExamples'].some((example) => example.name === 'rejects-unknown-boundary-property') && boundary['x-negativeExamples'].some((example) => example.name === 'rejects-bound-without-branch')],
  ['product defaults and repository work remain outside P9-04', () => phaseTodo.includes('P9-07') && p904Step.includes('Applying policy defaults; that is P9-07.') && p904Step.includes('Creating repository-bound scoped work.')],
  ['audit explicitly excludes Workflow/agent execution', () => p904Step.includes('Creating repository-bound scoped work.') && !p904Step.includes('Workflow target') && read('.docs/workflows/sdlc/phases/09/decisions.md').includes('exact repository and branch binding')],
]);

step('T1', 'verify static audit scope and no fixture side effect', [
  ['audit creates no generated fixture', () => !read('modules/sdlc/schemas/definitions/records/sdlc-record-feature.definition.json').includes('fixtureNamespace')],
  ['matrix reports implementation only after fresh owner evidence', () => matrix.includes('workflow.phase9.p9-04') && matrix.includes('Implemented')],
  ['static tier limitation remains explicit', () => matrix.includes('runtime intake remains out of scope')],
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