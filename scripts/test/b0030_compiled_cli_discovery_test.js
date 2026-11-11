#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const STRICT = process.argv.includes('--strict');
const expected = ['embeddings process', 'embeddings reconcile', 'embeddings requeue', 'embeddings recompute', 'embeddings status'];
const steps = [];

function step(id, title, fn) {
  try {
    const result = fn();
    const passed = result === true;
    steps.push({ id, title, passed });
    console.log(`${passed ? 'PASS' : 'FAIL'} ${id}: ${title}`);
    return passed;
  } catch (error) {
    steps.push({ id, title, passed: false });
    console.log(`FAIL ${id}: ${title} — ${error instanceof Error ? error.message : String(error)}`);
    return false;
  }
}

console.log('B0030 compiled CLI discovery audit');
console.log(`Scope: build-aware command discovery and fresh-process registry inspection; no database/provider behavior is claimed.`);

const built = step('B1', 'build succeeds before compiled discovery', () => {
  const result = spawnSync('npm', ['run', 'build'], { cwd: ROOT, encoding: 'utf8' });
  if (result.status !== 0) console.log(result.stdout || result.stderr);
  return result.status === 0;
});

if (built) {
  step('B2', 'fresh compiled process discovers every embedding command', () => {
    const probe = `import { discoverCommands } from './dist/cli/main.js'; const names = (await discoverCommands()).map((command) => command.name); const expected = ${JSON.stringify(expected)}; if (!expected.every((name) => names.includes(name))) { console.error(JSON.stringify({ expected, names })); process.exit(1); } console.log(JSON.stringify({ expected, names: names.filter((name) => name.startsWith('embeddings ')) }));`;
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', probe], { cwd: ROOT, encoding: 'utf8' });
    if (result.status !== 0) console.log(result.stdout || result.stderr);
    return result.status === 0;
  });
}

const passed = steps.length > 0 && steps.every((result) => result.passed);
console.log(`Audit result: ${passed ? 'PASS' : 'FAIL'}`);
if (STRICT && !passed) process.exit(1);