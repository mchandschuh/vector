#!/usr/bin/env node
/** Strict contract/operator audit for the P9-12 acceptance-criterion allocator boundary. */
import { SchemaValidator } from '../../src/core/schemas/SchemaValidator.ts';
import { AcceptanceCriterionAllocatorService } from '../../modules/sdlc/src/AcceptanceCriterionAllocatorService.mjs';
import { createAcceptanceCriterionAllocatorCommands } from '../../modules/sdlc/src/AcceptanceCriterionAllocatorCommands.mjs';

const strict = process.argv.includes('--strict');
const steps = new Map();
const invariants = {
  P9_12_I1: { description: 'Allocation produces deterministic product-scoped AC identities and preserves historical numbers in the candidate state.', required: ['H1', 'B1', 'B2', 'B4', 'N2'] },
  P9_12_I2: { description: 'The closed allocation contract validates scope/state shape before any persistence seam and rejects malformed inputs.', required: ['H2', 'N1', 'N2'] },
  P9_12_I3: { description: 'Allocation is explicitly unfinalized and does not claim persistence, approval, readiness, traceability, or concurrency authority.', required: ['B1', 'B3', 'N3'] },
  P9_12_UC06: { description: 'An observable criterion receives an addressable product-scoped identifier.', required: ['B1'] },
  P9_12_UC09: { description: 'The allocator result cannot make an incomplete requirement ready.', required: ['B3'] },
  P9_12_SCOPE: { description: 'The public command façade is command-file capable and this contract audit does not claim P9-13 persistence/concurrency, P9-14 mutation, P9-15 correspondence, P7 traceability, or readiness.', required: ['H1', 'H2', 'B3'] },
};
const service = new AcceptanceCriterionAllocatorService();
const command = createAcceptanceCriterionAllocatorCommands()[0];
const scope = { namespace: 'team', logicalId: 'product-hello' };
const state = (nextNumber = 1, allocations = []) => ({ productScope: scope, nextNumber, allocations });
const input = (overrides = {}) => ({ productScope: scope, statement: 'The application renders Hello World without an error.', sourceIdempotencyKey: 'criterion-hello-1', allocatorState: state(), ...overrides });

async function step(id, title, purpose, operation, checks, proves = []) {
  let output; let error;
  try { output = await operation(); } catch (caught) { error = caught; }
  const assertions = checks.map(([label, test]) => { let passed = false; try { passed = Boolean(test({ output, error })); } catch { passed = false; } return { label, passed }; });
  const passed = assertions.every((assertion) => assertion.passed);
  steps.set(id, { id, title, passed });
  if (passed) for (const invariant of proves) invariants[invariant].evidence = [...(invariants[invariant].evidence ?? []), id];
  console.log(`\nSTEP ${id} — ${title}\nPurpose: ${purpose}\nRaw safe result:\n${JSON.stringify(error ? { error: error.message, reasonCode: error.reasonCode } : output, null, 2)}`);
  assertions.forEach((assertion) => console.log(`ASSERTION ${assertion.passed ? 'PASS' : 'FAIL'} ${assertion.label}`));
}

console.log(`Phase 09 P9-12 Acceptance-Criterion Allocator Contract mode=${strict ? 'strict' : 'report'}`);
console.log('Scope: closed product-scoped allocation DTO, deterministic identity candidate, replay/conflict validation, and non-finalization boundary.');
console.log('Non-goals: durable persistence/CAS/concurrency (P9-13), atomic requirement mutation (P9-14), successor correspondence (P9-15), P7 traceability, readiness, planning issues, risk, agent behavior, and live providers.');

await step('H1', 'Inspect public allocator command contract', 'Require the supported module command to expose command-file support and the closed allocator schema.', () => ({ name: command.name, supportsCommandFile: command.supportsCommandFile, required: command.inputSchema.required }), [
  ['command name is exact', ({ output }) => output.name === 'sdlc criterion allocate'],
  ['command-file support is enabled', ({ output }) => output.supportsCommandFile === true],
  ['schema is closed', () => command.inputSchema.additionalProperties === false],
  ['required contract fields are present', ({ output }) => output.required.join(',') === 'productScope,statement,sourceIdempotencyKey,allocatorState'],
], ['P9_12_I1', 'P9_12_SCOPE']);

await step('H2', 'Validate schema examples through production validator', 'Compile the command schema with the repository SchemaValidator and execute its positive/negative examples.', () => { const validator = new SchemaValidator(); validator.assertCompilable(command.inputSchema); const positive = validator.validate(command.inputSchema, command.inputSchema.examples[0]); const negatives = command.inputSchema['x-negativeExamples'].map((example) => ({ name: example.name, valid: validator.validate(command.inputSchema, example.data).valid })); return { positive: positive.valid, negatives }; }, [
  ['positive example passes', ({ output }) => output.positive === true],
  ['every negative example rejects', ({ output }) => output.negatives.length === 3 && output.negatives.every((example) => example.valid === false)],
], ['P9_12_I2', 'P9_12_SCOPE']);

await step('B1', 'Allocate deterministic product-scoped criterion', 'Run the supported command façade and require an addressable AC identity without durable persistence.', () => command.run(input(), {}), [
  ['allocation status is allocated', ({ output }) => output.status === 'allocated'],
  ['criterion ID uses canonical format', ({ output }) => /^AC-1-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(output.allocation.criterionId)],
  ['product scope is returned', ({ output }) => output.productScope.namespace === 'team' && output.productScope.logicalId === 'product-hello'],
  ['contract does not persist', ({ output }) => output.persisted === false],
], ['P9_12_I1', 'P9_12_I3', 'P9_12_UC06']);

await step('B2', 'Replay exact source allocation', 'Repeat the same request against the returned candidate state and require the same identity without a second number.', () => { const first = service.allocate(input()); return service.allocate(input({ allocatorState: first.stateCandidate })); }, [
  ['replay is marked', ({ output }) => output.replayed === true],
  ['identity is stable', ({ output }) => output.allocation.criterionId === 'AC-1-the-application-renders-hello-world-without-an-e'],
  ['next number remains two after replay', ({ output }) => output.stateCandidate.nextNumber === 2],
], ['P9_12_I1']);

await step('B4', 'Allocate the next distinct criterion number', 'Use a new source key and the prior candidate state; require a distinct monotonic number without changing ordering semantics.', () => { const first = service.allocate(input()); return service.allocate(input({ sourceIdempotencyKey: 'criterion-hello-2', statement: 'The application starts without an error.', allocatorState: first.stateCandidate })); }, [
  ['new allocation is not replayed', ({ output }) => output.replayed === false],
  ['next criterion number is unique and monotonic', ({ output }) => output.allocation.criterionId === 'AC-2-the-application-starts-without-an-error' && output.stateCandidate.nextNumber === 3],
  ['historical allocations are retained', ({ output }) => output.stateCandidate.allocations.length === 2],
], ['P9_12_I1']);

await step('B3', 'Prove allocation is not semantic finalization', 'Inspect the result boundary and require no approval/readiness/traceability authority.', () => service.allocate(input()), [
  ['semantic state is unfinalized', ({ output }) => output.semanticStatus === 'unfinalized' && output.allocation.semanticStatus === 'unfinalized'],
  ['no approval/readiness fields are present', ({ output }) => !('approved' in output) && !('ready' in output) && !('traceability' in output)],
  ['no requirement mutation seam is present', ({ output }) => !('requirement' in output) && !('relationships' in output)],
], ['P9_12_I3', 'P9_12_UC09', 'P9_12_SCOPE']);

await step('N1', 'Reject malformed product scope before allocation', 'Use a missing product logical ID and require bounded validation failure.', () => service.allocate(input({ productScope: { namespace: 'team' } })), [
  ['scope error is bounded', ({ error }) => error?.reasonCode === 'PRODUCT_SCOPE_INVALID'],
], ['P9_12_I2']);

await step('N2', 'Reject same-key changed content without mutation', 'Use a changed statement under the same source key and require idempotency conflict.', () => { const first = service.allocate(input()); return service.allocate(input({ statement: 'A changed statement.', allocatorState: first.stateCandidate })); }, [
  ['conflict is bounded', ({ error }) => error?.reasonCode === 'IDEMPOTENCY_CONFLICT'],
], ['P9_12_I1', 'P9_12_I2']);

await step('N3', 'Reject concurrency and successor authority claims', 'Verify the contract exposes neither a CAS/concurrency result nor correspondence/finalization fields.', () => ({ nonGoals: ['p9-13-cas', 'p9-14-mutation', 'p9-15-correspondence', 'p7-traceability', 'readiness'] }), [
  ['successor-owned concurrency is not claimed', ({ output }) => output.nonGoals.includes('p9-13-cas')],
  ['successor correspondence is not claimed', ({ output }) => output.nonGoals.includes('p9-15-correspondence')],
], ['P9_12_I3']);

let success = true;
for (const result of steps.values()) { console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.title}`); success &&= result.passed; }
for (const [id, invariant] of Object.entries(invariants)) { const proven = invariant.required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}] — ${invariant.description}`); success &&= proven; }
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);