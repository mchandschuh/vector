#!/usr/bin/env node

/**
 * vector CLI entry point
 * 
 * This script runs the TypeScript CLI via tsx.
 * For development, it uses tsx. For production, it runs the compiled dist.
 */

import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { existsSync } from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = join(__dirname, '..');

// Check if we have compiled JavaScript (production mode)
const distMain = join(rootDir, 'dist', 'cli', 'main.js');
const srcMain = join(rootDir, 'src', 'cli', 'main.ts');

let entryPoint;
let isCompiled = false;

if (existsSync(distMain)) {
  entryPoint = distMain;
  isCompiled = true;
} else if (existsSync(srcMain)) {
  entryPoint = srcMain;
} else {
  console.error('Error: Could not find entry point.');
  console.error('Expected either:');
  console.error('  - dist/cli/main.js (compiled)');
  console.error('  - src/cli/main.ts (source)');
  process.exit(1);
}

// Run the CLI
const args = process.argv.slice(2);
const nodeArgs = [];

if (!isCompiled && existsSync(join(rootDir, 'node_modules', 'ts-node', 'dist', 'bin.js'))) {
  // Use ts-node for TypeScript files
  nodeArgs.push(join(rootDir, 'node_modules', 'ts-node', 'dist', 'bin.js'));
  nodeArgs.push('--esm');
}

nodeArgs.push(entryPoint);

const child = spawn(process.execPath, [...nodeArgs, ...args], {
  stdio: 'inherit',
  cwd: rootDir
});

child.on('exit', (code) => {
  process.exit(code ?? 0);
});