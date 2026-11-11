#!/usr/bin/env node
/** Static migration-surface audit for the retired step_iterator.js entrypoint. */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCRIPT = join(ROOT, 'automation', 'step_iterator.js');
const strict = process.argv.includes('--strict');

function run(args) {
  const proc = spawnSync('node', [SCRIPT, ...args], { cwd: ROOT, encoding: 'utf8' });
  return { code: proc.status, text: `${proc.stdout ?? ''}${proc.stderr ?? ''}` };
}

const help = run(['--help']);
const invocation = run(['--steps-dir', 'automation/test/fixtures/step_iterator/steps']);
const passed = help.code === 0 && invocation.code === 1
  && help.text.includes('has been retired') && help.text.includes('automation/orchestrator.js --config')
  && invocation.text.includes('planner -> problem_decomposer -> sequential implementor configuration');

console.log('step_iterator_test.js -- migration-surface audit');
console.log(`${passed ? 'PASS' : 'FAIL'} retired entrypoint explains the direct pipeline migration`);
if (strict && !passed) process.exit(1);