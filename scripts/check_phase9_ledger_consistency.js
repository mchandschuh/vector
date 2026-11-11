#!/usr/bin/env node

import { readFileSync } from 'node:fs';

const root = process.cwd();
const todoPath = `${root}/.docs/workflows/sdlc/phases/09/todo.md`;
const matrixPath = `${root}/.docs/workflows/sdlc/phases/09/audit-matrix.md`;
const manifestPath = `${root}/scripts/test/audit-manifest.json`;
const expected = new Map([
  ['P9-78', {
    ruleId: 'workflow.phase9.p9-78',
    ownerId: 'audit.phase9.p9-78-existing-commit-scoped-design-explorer-and-p6-readiness-composition',
    script: 'phase9_p9_78_existing_commit_scoped_design_explorer_and_p6_readiness_composition_test.js',
  }],
  ['P9-79', {
    ruleId: 'workflow.phase9.p9-79',
    ownerId: 'audit.phase9.p9-79-full-deterministic-fake-provider-path-through-p8-execution-boundary',
    script: 'phase9_p9_79_full_deterministic_fake_provider_path_through_p8_execution_boundary_test.js',
  }],
]);

const failures = [];
const todoRows = tableRows(readFileSync(todoPath, 'utf8')).filter((cells) => expected.has(cells[0]));
const matrixRows = tableRows(readFileSync(matrixPath, 'utf8')).filter((cells) => cells[0]?.startsWith('workflow.phase9.p9-'));
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

for (const [step, contract] of expected) {
  const todo = todoRows.find((cells) => cells[0] === step);
  const matrix = matrixRows.find((cells) => cells[0] === contract.ruleId);
  const audit = manifest.audits.find((entry) => entry.id === contract.ownerId);
  if (!todo) failures.push(`${step}: missing Phase 09 todo row`);
  if (!matrix) failures.push(`${step}: missing audit-matrix row ${contract.ruleId}`);
  if (!audit) failures.push(`${step}: missing manifest owner ${contract.ownerId}`);
  if (todo) {
    if (unmarkdown(todo[4]) !== contract.ownerId) failures.push(`${step}: todo owner is '${todo[4]}'`);
    if (!todo[5]?.startsWith('proven')) failures.push(`${step}: todo status is not proven`);
  }
  if (matrix) {
    if (unmarkdown(matrix[2]) !== contract.ownerId) failures.push(`${step}: matrix owner is '${matrix[2]}'`);
    if (!matrix[5]?.startsWith('implemented')) failures.push(`${step}: matrix status is not implemented`);
  }
  if (audit && audit.script !== contract.script) failures.push(`${step}: manifest script is '${audit.script}'`);
}

if (failures.length) {
  console.error(`Phase 09 ledger consistency check failed (${failures.length} issue(s)):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log('Phase 09 ledger consistency check passed: P9-78/P9-79 todo, matrix, and manifest ownership/status agree.');

function tableRows(content) {
  return content.split('\n')
    .filter((line) => line.trim().startsWith('|'))
    .map((line) => line.trim().slice(1, -1).split('|').map((cell) => unmarkdown(cell.trim())))
    .filter((cells) => cells.length > 1 && !cells.every((cell) => /^[-: ]+$/u.test(cell)));
}

function unmarkdown(value) {
  return value.replace(/^`|`$/gu, '');
}