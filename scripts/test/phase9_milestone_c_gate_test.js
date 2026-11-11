#!/usr/bin/env node
/** Static/evidence-only Milestone C gate; fresh aggregate promotion is mandatory and separate. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('../..', import.meta.url)));
const strict = process.argv.includes('--strict');
const phaseTodo = readFileSync(join(root, '.docs/workflows/sdlc/phases/09/todo.md'), 'utf8');
const matrix = readFileSync(join(root, '.docs/workflows/sdlc/phases/09/audit-matrix.md'), 'utf8');
const manifest = JSON.parse(readFileSync(join(root, 'scripts/test/audit-manifest.json'), 'utf8'));
const rows = Array.from({ length: 10 }, (_, index) => `P9-${String(index + 25).padStart(2, '0')}`);
const requiredInvariantIds = rows.map((row) => `${row.replace('-', '_')}_I1`);
const steps = new Map();
const invariants = {
  P9_35_I1: { description: 'Every P9-25–P9-34 implementation row is proven and has fresh dedicated evidence.', required: ['H1', 'H2'] },
  P9_35_I2: { description: 'Matrix and manifest ownership is complete, unique, correctly tiered, and distinguishes deterministic/proposal/public-surface owners.', required: ['H2', 'H3'] },
  P9_35_I3: { description: 'Provider-free graph/clarification operator evidence is delegated to dedicated owners with separate proposal and human-answer semantics.', required: ['H3', 'H4'] },
  P9_35_PROMOTION: { description: 'This evidence-only gate never self-promotes and delegates promotion to the mandatory fresh aggregate with exact exemptions.', required: ['H5'] },
};

function step(id, title, purpose, operation, assertions, proves = []) {
  let output; let error; let exit = 0;
  try { output = operation(); } catch (caught) { exit = 1; error = caught; output = { message: caught instanceof Error ? caught.message : String(caught) }; }
  const checks = assertions.map(([label, test]) => { let passed = false; try { passed = Boolean(test({ output, error, exit })); } catch { passed = false; } return { label, passed }; });
  const passed = exit === 0 && checks.every((check) => check.passed);
  steps.set(id, { id, title, passed });
  if (passed) for (const invariant of proves) invariants[invariant].evidence = [...(invariants[invariant].evidence ?? []), id];
  console.log(`\nSTEP ${id} — ${title}\nPurpose: ${purpose}\nExpected exit: 0; actual exit: ${exit}\nRaw safe result:\n${JSON.stringify(output, null, 2)}`);
  console.log(`ASSERTION ${exit === 0 ? 'PASS' : 'FAIL'} expected exit 0`);
  checks.forEach((check) => console.log(`ASSERTION ${check.passed ? 'PASS' : 'FAIL'} ${check.label}`));
}

console.log(`Phase 09 Milestone C Promotion Gate mode=${strict ? 'strict' : 'report'}`);
console.log('Scope: P9-25–P9-34 evidence inventory, matrix/manifest ownership, provider-free graph/clarification semantics, and mandatory aggregate delegation.');
console.log('Non-goals: runtime repair, repository binding, agent execution, live-provider evidence, product finalization, and module-private DDL.');

step('H1', 'Inventory proven Milestone C implementation rows', 'Read the authoritative Phase 09 ledger and require P9-25 through P9-34 to be proven before promotion.', () => ({ rows: rows.map((row) => ({ row, line: phaseTodo.split('\n').find((line) => line.startsWith(`| ${row} |`)) ?? null })) }), [['all rows exist', ({ output }) => output.rows.every((entry) => entry.line)], ['all rows are proven', ({ output }) => output.rows.every((entry) => /\| proven\b/.test(entry.line))]], ['P9_35_I1']);

step('H2', 'Reconcile one dedicated owner per implementation row', 'Require each proven row to have one matching matrix rule and one executable manifest owner with its row invariant represented.', () => {
  const owners = rows.map((row) => {
    const rule = `workflow.phase9.${row.toLowerCase()}`;
    const matrixLine = matrix.split('\n').find((line) => line.includes(`\`${rule}\``));
    const manifestOwners = manifest.audits.filter((audit) => audit.matrixRuleIds?.includes(rule));
    return { row, rule, matrixLine: Boolean(matrixLine), manifestOwners: manifestOwners.map((audit) => ({ id: audit.id, script: audit.script, type: audit.type, invariantIds: audit.invariantIds ?? [] })) };
  });
  return { owners, requiredInvariantIds, missingInvariantOwners: requiredInvariantIds.filter((id) => !manifest.audits.some((audit) => audit.invariantIds?.includes(id))) };
}, [['every matrix rule exists', ({ output }) => output.owners.every((owner) => owner.matrixLine)], ['one owner per row', ({ output }) => output.owners.every((owner) => owner.manifestOwners.length === 1)], ['every row invariant is represented', ({ output }) => output.missingInvariantOwners.length === 0], ['all owners have scripts', ({ output }) => output.owners.every((owner) => existsSync(join(root, 'scripts/test', owner.manifestOwners[0]?.script ?? '')))]], ['P9_35_I1', 'P9_35_I2']);

step('H3', 'Verify gate registration and semantic owner separation', 'Require one static gate owner, unique scripts, operational implementation owners, and separate proposal/human-answer/dirtying owners.', () => {
  const gate = manifest.audits.filter((audit) => audit.id === 'audit.phase9.milestone-c-gate');
  const scripts = manifest.audits.map((audit) => audit.script);
  const implementationOwners = rows.map((row) => { const rule = `workflow.phase9.${row.toLowerCase()}`; return manifest.audits.find((audit) => audit.matrixRuleIds?.includes(rule)); });
  const proposalOwner = manifest.audits.find((audit) => audit.invariantIds?.includes('P9_32_I1'));
  const answerOwner = manifest.audits.find((audit) => audit.invariantIds?.includes('P9_31_I1'));
  const dirtyOwner = manifest.audits.find((audit) => audit.invariantIds?.includes('P9_33_I1'));
  return { gate, duplicateScripts: scripts.filter((script, index) => scripts.indexOf(script) !== index), implementationTypes: implementationOwners.map((audit) => audit?.type), separated: { proposal: proposalOwner?.script, answer: answerOwner?.script, dirtying: dirtyOwner?.script } };
}, [['gate owner present', ({ output }) => output.gate.length === 1 && output.gate[0].script === 'phase9_milestone_c_gate_test.js'], ['gate is static', ({ output }) => output.gate[0]?.type === 'static'], ['no duplicate scripts', ({ output }) => output.duplicateScripts.length === 0], ['implementation owners are operational', ({ output }) => output.implementationTypes.every((type) => type === 'operational')], ['proposal/answer/dirtying owners are distinct', ({ output }) => new Set(Object.values(output.separated)).size === 3]], ['P9_35_I2', 'P9_35_I3']);

step('H4', 'Verify provider-free public-surface delegation', 'Require every implementation owner to declare provider-free non-goals and the exact P9-25–P9-34 invariant family without collapsing proposal and human authority.', () => {
  const owners = rows.map((row) => { const rule = `workflow.phase9.${row.toLowerCase()}`; return manifest.audits.find((audit) => audit.matrixRuleIds?.includes(rule)); });
  return { owners: owners.map((audit) => ({ id: audit?.id, type: audit?.type, invariants: audit?.invariantIds ?? [], nonGoals: audit?.nonGoals ?? [] })), liveClaimed: owners.filter((audit) => (audit?.nonGoals ?? []).some((value) => /live-agent|live provider/i.test(value))).map((audit) => audit.id) };
}, [['all implementation owners operational', ({ output }) => output.owners.every((owner) => owner.type === 'operational')], ['all row invariants present', ({ output }) => output.owners.every((owner) => owner.invariants.some((id) => /_I1$/.test(id)))], ['live/provider limits declared', ({ output }) => output.owners.every((owner) => owner.nonGoals.some((value) => /live provider|live-agent|provider/i.test(value)))], ['proposal authority remains explicit', ({ output }) => output.owners.find((owner) => owner.id.includes('p9-32'))?.nonGoals.some((value) => /finalization|human answer/i.test(value))]], ['P9_35_I3']);

step('H5', 'Record mandatory fresh aggregate promotion boundary', 'The static gate delegates actual promotion to a fresh aggregate and records the only approved direct blocked-row exemptions without claiming aggregate success.', () => ({ aggregateCommand: 'npm run audit:log-all', promotedByThisOwner: false, requiredAggregateOwner: 'audit:log-all', conditionalException: { directBlocked: ['audit.phase8-real-agent-javascript', 'audit.phase8-real-agent-python'], finalGateAllowedOnlyForThoseCauses: true, allRemainBlocked: true, noLiveEvidence: true } }), [['fresh aggregate is mandatory', ({ output }) => output.aggregateCommand === 'npm run audit:log-all'], ['static owner does not self-promote', ({ output }) => output.promotedByThisOwner === false], ['exact exemptions recorded', ({ output }) => output.conditionalException.directBlocked.length === 2 && output.conditionalException.finalGateAllowedOnlyForThoseCauses === true], ['exemptions do not become evidence', ({ output }) => output.conditionalException.allRemainBlocked === true && output.conditionalException.noLiveEvidence === true]], ['P9_35_PROMOTION']);

let success = true;
for (const result of steps.values()) { console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.title}`); success &&= result.passed; }
for (const [id, invariant] of Object.entries(invariants)) { const proven = invariant.required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}] — ${invariant.description}`); success &&= proven; }
console.log(`Gate inventory result: ${success ? 'PASS — fresh aggregate still required' : 'FAIL'}`);
if (strict && !success) process.exit(1);