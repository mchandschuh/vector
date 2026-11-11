#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const root = new URL('..', import.meta.url).pathname;
const runner = `${root}/scripts/test_all.js`;
const shell = readFileSync(`${root}/scripts/audit_log_all.sh`, 'utf8');
const manifest = readFileSync(`${root}/scripts/test/audit-manifest.json`, 'utf8');
const steps = [];
function run(args, env = {}) { return spawnSync(process.execPath, [runner, ...args], { cwd: root, env: { ...process.env, ...env }, encoding: 'utf8' }); }
function step(id, title, check) { const passed = Boolean(check()); steps.push({ id, passed }); console.log(`${passed ? 'PASS' : 'FAIL'} ${id}: ${title}`); }

console.log('P9-54 aggregate runner mode selection audit');
step('H1', 'default check selects mock owner but not live owner', () => { const result = run(['--check']); return result.status === 0 && result.stdout.includes('audit.phase9.requirement-author-mock') && !result.stdout.includes('audit.phase9.requirement-author-live') && result.stdout.includes('live-agents=disabled'); });
step('B1', 'explicit live check selects both distinct owners', () => { const result = run(['--check', '--allow-live-agents']); return result.status === 0 && result.stdout.includes('audit.phase9.requirement-author-mock') && result.stdout.includes('audit.phase9.requirement-author-live') && result.stdout.includes('live-agents=enabled'); });
step('N1', 'unknown runner options fail closed', () => { const result = run(['--check', '--not-a-supported-option']); return result.status !== 0 && result.stderr.includes('Unsupported aggregate option'); });
step('N2', 'shell wrapper recognizes explicit live selection without secrets', () => shell.includes('--allow-live-agents') && shell.includes('npm_config_allow_live_agents') && shell.includes('LIVE_AUDIT_EVIDENCE_FILE') && shell.includes('evidence_absent=true') && shell.includes('unsupported_option') && !/P9_REQUIREMENT_AUTHOR_API_KEY=/.test(shell));
step('T0', 'shell wrapper removes and verifies every unique live-run artifact prefix', () => shell.includes('/host-tmp/${RUN_ID}-*') && shell.includes('compgen -G "/tmp/${RUN_ID}-*"') && shell.includes('artifacts_absent=true'));
step('T1', 'manifest and scripts remain inspectable', () => manifest.includes('audit.phase9.requirement-author-mock') && manifest.includes('audit.phase9.requirement-author-live'));
const success = steps.every((entry) => entry.passed);
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`);
if (process.argv.includes('--strict') && !success) process.exit(1);