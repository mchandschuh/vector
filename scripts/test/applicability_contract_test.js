#!/usr/bin/env node
/** Contract-only evidence for generic module-owned applicability selection and output normalization. */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..'); const strict = process.argv.includes('--strict');
const command = ['test', '--', '--run', 'tests/unit/applicability/EvidenceApplicabilityService.test.ts']; const run = spawnSync('npm', command, { cwd: root, encoding: 'utf8' });
const invariants = { APPLICABILITY_SELECTS_EXACT_OWNER_PROVIDER: ['B1'], APPLICABILITY_OUTPUT_IS_DETERMINISTIC: ['B1'], APPLICABILITY_UNAVAILABLE_OR_AMBIGUOUS_IS_UNVERIFIABLE: ['N1'] };
console.log('Generic Applicability Protocol Audit'); console.log(`Repository: ${root}\nMode: ${strict ? 'strict' : 'report'}`);
console.log('Scope: CONTRACT-ONLY unit evidence for owner-version provider selection and deterministic generic output.'); console.log('Non-goals: module-specific policy semantics, CLI/context wiring, persistence, and command findings.');
for (const [id, steps] of Object.entries(invariants)) console.log(`INVARIANT ${id} requires ${steps.join(', ')}`);
console.log('\nSTEP B1: select the exact definition owner provider and canonicalize provider reasons'); console.log('STEP N1: missing, mismatched, or ambiguous providers return unverifiable rather than inferred applicability');
console.log(`Process invocation: npm ${command.join(' ')}`); console.log(`--- STDOUT ---\n${run.stdout || '(empty)'}\n--- STDERR ---\n${run.stderr || '(empty)'}\n--- EXIT CODE ---\n${run.status ?? 1}`);
const passed = run.status === 0; for (const [id, steps] of Object.entries(invariants)) console.log(`${passed ? 'PROVEN' : 'NOT PROVEN'} ${id} [${steps.join(', ')}]`); console.log(`Audit result: ${passed ? 'PASS' : 'FAIL'}`); if (strict && !passed) process.exit(1);