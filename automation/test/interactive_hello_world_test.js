#!/usr/bin/env node
import assert from 'node:assert/strict';
import { helloWorldSpec, isSupportedCommand, normalizeLanguage, parseArgs } from '../interactive_hello_world.js';

assert.deepEqual(parseArgs(['--command', 'build a hello world app', '--language', 'js']), {
  command: 'build a hello world app', language: 'js', provider: null, model: null, help: false,
});
assert.equal(isSupportedCommand('build a hello world app'), true);
assert.equal(isSupportedCommand('deploy a web service'), false);
assert.equal(normalizeLanguage('js'), 'javascript');
assert.equal(normalizeLanguage('python3'), 'python');
assert.deepEqual(helloWorldSpec('javascript'), { language: 'javascript', file: 'index.js', command: 'node', args: ['index.js'] });
assert.deepEqual(helloWorldSpec('python'), { language: 'python', file: 'main.py', command: 'python3', args: ['main.py'] });
assert.throws(() => normalizeLanguage('rust'), /Unsupported language/);
console.log('interactive Hello World helper tests passed');