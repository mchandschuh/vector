#!/usr/bin/env node

/**
 * Operator-facing contract audit for the first habits module slice.
 *
 * This audit deliberately proves module loading, schema contracts, command
 * planning, and invalid-input boundaries without claiming PostgreSQL
 * persistence, score causality, or research evidence quality.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SchemaValidator } from '../../src/core/schemas/SchemaValidator.ts';

const root = join(fileURLToPath(new URL('../..', import.meta.url)));
const strict = process.argv.includes('--strict');
const { vdbDomainModule } = await import(join(root, 'modules/habits/index.mjs'));
const commands = Object.fromEntries(vdbDomainModule.createCommands().map((command) => [command.name, command]));
const steps = [];

const habitVersion = {
  namespace: 'audit', logicalId: 'audit-habit', recordId: 'rec-habit-v1', version: 1, isCurrent: true, logicalType: 'habit',
  payload: { objective: 'Audit habit.', status: 'candidate', cue: 'After lunch.', craving: 'Feel progress.', response: 'Read one page.', reward: 'Enjoy completion.' },
};

function recordStep(id, title, purpose, passed, details = {}) {
  steps.push({ id, title, purpose, passed, details });
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id}: ${title}`);
  console.log(`Purpose: ${purpose}`);
  console.log(JSON.stringify(details));
}

function context(overrides = {}) {
  return {
    namespace: 'audit', dryRun: true, clock: { now: () => '2026-11-11T13:00:00Z' },
    records: {
      getHistory: async (logicalId) => logicalId === 'audit-habit' ? [habitVersion] : (() => { throw Object.assign(new Error('missing'), { code: 'NOT_FOUND' }); })(),
      list: async (input) => ({ records: [], total: 0, ...input }),
      create: async () => ({ logicalId: 'audit-habit', recordId: 'rec-habit-v1', version: 1 }),
    },
    mutationPlans: { execute: async () => ({ operationReceipts: [] }) },
    ...overrides,
  };
}

recordStep('H1', 'module exposes the habits command family', 'Confirm the trusted module exports the four requested CLI commands.', ['habits add', 'habits list', 'habits score', 'habits note'].every((name) => commands[name]));

const validator = new SchemaValidator();
let schemaExamplesValid = true;
for (const schema of vdbDomainModule.schemas) {
  const artifact = JSON.parse(await readFile(join(root, 'modules/habits', schema.artifactPath), 'utf8'));
  const jsonSchema = artifact.payload.jsonSchema;
  validator.assertCompilable(jsonSchema);
  schemaExamplesValid = schemaExamplesValid && (jsonSchema.examples ?? []).every((example) => validator.validate(jsonSchema, example).valid);
}
recordStep('H2', 'module schemas compile and accept positive examples', 'Confirm the three record contracts are executable and their examples validate.', schemaExamplesValid, { schemaCount: vdbDomainModule.schemas.length });

const scoreResult = await commands['habits score'].run({ habitId: 'audit-habit', scores: { cognitive: 3, resourceCost: 1 } }, context());
recordStep('B1', 'score command builds an atomic dry-run plan', 'Confirm scoring produces a score record plus scoreFor relationship without persistence in dry-run mode.', scoreResult.persisted === false && scoreResult.operationCount === 2, scoreResult);

const noteResult = await commands['habits note'].run({ habitId: 'audit-habit', notes: 'A free-text audit observation.', observedAt: '2026-11-11T13:00:00Z' }, context());
recordStep('B2', 'note command builds an atomic dry-run plan', 'Confirm note creation produces an observation record plus observationOf relationship without persistence in dry-run mode.', noteResult.persisted === false && noteResult.operationCount === 2, noteResult);

let rejected = false;
try {
  await commands['habits score'].run({ habitId: 'audit-habit', scores: { cognitive: 6 } }, context());
} catch {
  rejected = true;
}
recordStep('N1', 'invalid score is rejected before planning', 'Confirm out-of-range scores cannot produce a mutation plan.', rejected);

const required = ['H1', 'H2', 'B1', 'B2', 'N1'];
const passed = steps.every((step) => step.passed) && required.every((id) => steps.find((step) => step.id === id)?.passed);
console.log(`Result: ${passed ? 'PROVEN' : 'NOT PROVEN'}`);
console.log('Non-goals: PostgreSQL persistence, trusted installation lifecycle, research evidence quality, causal validity, adherence, outcome measurement, and automatic LLM scoring.');
if (strict && !passed) process.exit(1);