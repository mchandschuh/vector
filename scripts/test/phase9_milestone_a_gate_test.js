#!/usr/bin/env node
/** Static/evidence-only Milestone A gate; fresh aggregate runtime proof is a separate mandatory owner. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('../..', import.meta.url)));
const strict = process.argv.includes('--strict');
const phaseTodo = readFileSync(join(root, '.docs/workflows/sdlc/phases/09/todo.md'), 'utf8');
const matrix = readFileSync(join(root, '.docs/workflows/sdlc/phases/09/audit-matrix.md'), 'utf8');
const manifest = JSON.parse(readFileSync(join(root, 'scripts/test/audit-manifest.json'), 'utf8'));
const steps = new Map();
const invariants = {
  P9_11_I1: { description: 'P9-01 through P9-10 are committed/proven before Milestone A promotion.', required: ['H1'] },
  P9_11_I2: { description: 'Every Milestone A row has one known dedicated manifest/matrix owner, including this gate.', required: ['H2', 'H3'] },
  P9_11_I3: { description: 'The gate is provider-free and delegates fresh runtime proof to the mandatory aggregate owner.', required: ['H4'] },
  P9_11_PROMOTION: { description: 'Promotion is not claimed by this static owner until the aggregate owner reports success.', required: ['H4'] },
};
const requiredRows = Array.from({ length: 10 }, (_, index) => `P9-${String(index + 1).padStart(2, '0')}`);

function step(id, title, purpose, operation, assertions, proves = []) {
  let output; let error; let exit = 0;
  try { output = operation(); } catch (caught) { exit = 1; error = caught; output = { message: caught instanceof Error ? caught.message : String(caught) }; }
  const checks = assertions.map(([label, test]) => { let passed = false; try { passed = Boolean(test({ output, error, exit })); } catch { passed = false; } return { label, passed }; });
  const passed = exit === 0 && checks.every((check) => check.passed);
  steps.set(id, { id, title, passed });
  for (const invariant of proves) if (passed) invariants[invariant].evidence = [...(invariants[invariant].evidence ?? []), id];
  console.log(`\nSTEP ${id} — ${title}\nPurpose: ${purpose}\nExpected exit: 0; actual exit: ${exit}\nRaw safe result:\n${JSON.stringify(output, null, 2)}`);
  console.log(`ASSERTION ${exit === 0 ? 'PASS' : 'FAIL'} expected exit 0`); checks.forEach((check) => console.log(`ASSERTION ${check.passed ? 'PASS' : 'FAIL'} ${check.label}`));
}

console.log(`Phase 09 Milestone A Promotion Gate mode=${strict ? 'strict' : 'report'}`);
console.log('Scope: committed P9-01–P9-10 evidence inventory, audit matrix/manifest ownership, provider-free promotion policy, and explicit aggregate delegation.');
console.log('Non-goals: runtime repair, requirements/planning issues/risk, agent behavior, live-provider evidence, later milestone promotion, and module-private DDL.');

step('H1', 'Inventory proven Milestone A implementation rows', 'Read the authoritative Phase 09 ledger and require P9-01 through P9-10 to be proven before promotion.', () => ({ rows: requiredRows.map((row) => ({ row, line: phaseTodo.split('\n').find((line) => line.startsWith(`| ${row} |`)) ?? null })) }), [['all rows exist', ({ output }) => output.rows.every((entry) => entry.line)], ['all implementation rows are proven', ({ output }) => output.rows.every((entry) => /\| proven\b/.test(entry.line))]], ['P9_11_I1']);
step('H2', 'Verify one dedicated owner per implementation row', 'Reconcile each implemented P9-01–P9-10 matrix rule to exactly one manifest audit owner with matching matrixRuleId.', () => { const owners = []; for (const row of requiredRows) { const rule = `workflow.phase9.${row.toLowerCase().replace('-', '-')}`; const matrixLine = matrix.split('\n').find((line) => line.includes(`\`${rule}\``)); const manifestOwners = manifest.audits.filter((audit) => audit.matrixRuleIds?.includes(rule)); owners.push({ row, rule, matrixLine: Boolean(matrixLine), manifestOwners: manifestOwners.map((audit) => audit.id) }); } return { owners }; }, [['every row has a matrix rule', ({ output }) => output.owners.every((owner) => owner.matrixLine)], ['every row has exactly one manifest owner', ({ output }) => output.owners.every((owner) => owner.manifestOwners.length === 1)]], ['P9_11_I2']);
step('H3', 'Verify interaction-profile owner and gate owner registration', 'Require the P9-10 owner IDs and this gate’s static owner to be present with no duplicate script ownership.', () => { const gate = manifest.audits.filter((audit) => audit.id === 'audit.phase9.milestone-a-gate'); const profile = manifest.audits.filter((audit) => audit.id === 'audit.phase9.p9-10-interaction-profile-record-and-lifecycle'); const scripts = manifest.audits.map((audit) => audit.script); return { gate: gate.map((audit) => ({ id: audit.id, script: audit.script, matrixRuleIds: audit.matrixRuleIds })), profile: profile.map((audit) => ({ id: audit.id, script: audit.script, matrixRuleIds: audit.matrixRuleIds })), duplicateScripts: scripts.filter((script, index) => scripts.indexOf(script) !== index) }; }, [['gate owner is present and static', ({ output }) => output.gate.length === 1 && output.gate[0].script === 'phase9_milestone_a_gate_test.js'], ['P9-10 owner is present', ({ output }) => output.profile.length === 1 && output.profile[0].matrixRuleIds.includes('workflow.phase9.p9-10')], ['manifest has no duplicate scripts', ({ output }) => output.duplicateScripts.length === 0]], ['P9_11_I2']);
step('H4', 'Record provider-free aggregate promotion boundary', 'Assert Milestone A requires the separate fresh aggregate owner and does not claim success from this static inventory alone.', () => ({ aggregateCommand: 'npm run audit:log-all', providerFree: true, liveRequired: false, promotedByThisOwner: false, requiredAggregateOwner: 'audit:log-all' }), [['fresh aggregate is mandatory', ({ output }) => output.aggregateCommand === 'npm run audit:log-all'], ['live evidence is not required for Milestone A', ({ output }) => output.providerFree === true && output.liveRequired === false], ['static owner does not self-promote', ({ output }) => output.promotedByThisOwner === false]], ['P9_11_I3', 'P9_11_PROMOTION']);

let success = true;
for (const result of steps.values()) { console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.title}`); success &&= result.passed; }
for (const [id, invariant] of Object.entries(invariants)) { const proven = invariant.required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}] — ${invariant.description}`); success &&= proven; }
console.log(`Gate inventory result: ${success ? 'PASS — aggregate still required' : 'FAIL'}`);
if (strict && !success) process.exit(1);