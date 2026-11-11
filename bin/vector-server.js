#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const child = spawn(process.execPath, [join(root, 'dist', 'server', 'main.js'), ...process.argv.slice(2)], { cwd: root, stdio: 'inherit' });
child.once('exit', (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0); });
child.once('error', (error) => { console.error(error); process.exitCode = 1; });