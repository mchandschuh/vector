#!/usr/bin/env node

/** Strict operator audit for command-file execution, input schemas, and custom modules. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'src', 'cli', 'main.ts');
const STRICT = process.argv.includes('--strict');
const auditDatabase = auditDatabaseFromArgv(process.argv);
const databaseArgs = auditDatabaseArgs(auditDatabase);
const temp = mkdtempSync(join(tmpdir(), 'vdb-advanced-audit-'));
const commandFile = join(temp, 'commands.json');
const invalidCommandFile = join(temp, 'invalid-commands.json');
const results = [];
const invariants = {
  CUSTOM_MODULE_DISCOVERY: ['C1', 'C2'],
  COMMAND_FILES_ARE_SEQUENTIAL: ['F0', 'F1'],
  COMMAND_FILE_SCHEMA_REJECTION_IS_SAFE: ['F2'],
};

writeFileSync(join(temp, '.vdbrc.json'), JSON.stringify({ database: { host: 'localhost', port: 5432, database: 'vdb', user: 'postgres', password: '' } }));
writeFileSync(join(temp, 'placeholder'), '');
writeFileSync(join(temp, 'custom.command.mjs'), `export const echo = {
  apiVersion: 1, name: 'custom echo', command: 'custom echo', describe: 'Echo validated text', supportsCommandFile: true,
  inputSchema: { type: 'object', required: ['text'], properties: { text: { type: 'string', minLength: 1 } }, additionalProperties: false },
  builder: y => y.option('text', { type: 'string', demandOption: true }), parse: argv => ({ text: argv.text }),
  run: async input => ({ echoed: input.text })
};`);
const customModulePath = join(temp, 'custom.command.mjs');
writeFileSync(commandFile, JSON.stringify([{ command: 'custom echo', args: { text: 'first' } }, { command: 'custom echo', args: { text: 'second' } }]));
writeFileSync(invalidCommandFile, JSON.stringify({ command: 'custom echo', args: { text: 7 } }));

function json(text) { try { return JSON.parse(text.trim()); } catch { return undefined; } }
function run(id, args, expectedExit, checks) {
  console.log(`\n${'-'.repeat(110)}\nSTEP ${id}`);
  console.log(`User-facing command: vector ${args.map(JSON.stringify).join(' ')}`);
  const result = spawnSync(TSX, [CLI, '--local', ...args, ...databaseArgs], { cwd: temp, encoding: 'utf8', env: { ...process.env, VDB_COMMAND_PATHS: customModulePath } });
  const stdout = result.stdout ?? ''; const stderr = result.stderr ?? ''; const exit = typeof result.status === 'number' ? result.status : 1; const parsed = json(stdout) ?? json(stderr);
  console.log(`--- STDOUT ---\n${stdout.trim() || '(empty)'}\n--- STDERR ---\n${stderr.trim() || '(empty)'}\n--- EXIT ---\n${exit}`);
  let passed = exit === expectedExit; const evidence = [`${passed ? 'PASS' : 'FAIL'} exit ${exit} (expected ${expectedExit})`];
  for (const [label, check] of checks) { const checkPassed = check({ parsed, stdout, stderr }); evidence.push(`${checkPassed ? 'PASS' : 'FAIL'} ${label}`); passed &&= checkPassed; }
  evidence.forEach((line) => console.log(line)); results.push({ id, passed, evidence });
}

console.log(`${'='.repeat(110)}\nAdvanced Features Audit\n${'='.repeat(110)}\nFixture: ${temp}`);
run('C1', ['command', 'module', 'list', '--json'], 0, [['reports all modules as runner-level command-file capable with schemas', ({ parsed }) => Array.isArray(parsed?.modules) && parsed.modules.every((module) => module.supportsCommandFile === true && module.hasInputSchema === true) && parsed.modules.some((module) => module.name === 'custom echo' && module.source === 'custom' && typeof module.modulePath === 'string')]]);
run('C2', ['custom', 'echo', '--text', 'direct', '--json'], 0, [['dispatches the external module', ({ parsed }) => parsed?.echoed === 'direct']]);
const builtinCommandFile = join(temp, 'builtin-commands.json');
writeFileSync(builtinCommandFile, JSON.stringify({ command: 'command list', args: { prefix: 'schema' } }));
run('F0', ['--command-file', builtinCommandFile, '--json'], 0, [['executes a built-in command through the common runner', ({ parsed }) => parsed?.total === 1 && parsed?.results?.[0]?.command === 'command list' && parsed?.results?.[0]?.result?.commands?.every((command) => command.name.startsWith('schema '))]]);
run('F1', ['--command-file', commandFile, '--json'], 0, [['returns ordered results from the command file', ({ parsed }) => parsed?.action === 'command-file' && parsed?.total === 2 && parsed?.results?.[0]?.result?.echoed === 'first' && parsed?.results?.[1]?.result?.echoed === 'second']]);
run('F2', ['--command-file', invalidCommandFile, '--json'], 1, [['rejects schema-invalid input before custom run', ({ parsed }) => parsed?.error === 'COMMAND_SCHEMA_VALIDATION_FAILED' && parsed?.details?.command === 'custom echo']]);

console.log(`\n${'='.repeat(110)}\nAudit Summary\n${'='.repeat(110)}`);
let proven = true;
for (const result of results) console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.evidence.join(' | ')}`);
for (const [name, required] of Object.entries(invariants)) { const valid = required.every((id) => results.some((result) => result.id === id && result.passed)); console.log(`${valid ? 'PROVEN' : 'NOT PROVEN'} ${name}`); proven &&= valid; }
rmSync(temp, { recursive: true, force: true });
if (STRICT && (!proven || results.some((result) => !result.passed))) process.exit(1);