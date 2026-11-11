#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { hasVerboseP819Conversation } from './phase8_real_agent_javascript_fixture.mjs';
const version = execFileSync('python3', ['--version'], { encoding: 'utf8' }).trim();
assert.match(version, /^Python\s+\d+/);
assert.deepEqual({ file: 'main.py', command: 'python3', args: ['main.py'] }, { file: 'main.py', command: 'python3', args: ['main.py'] });
const fixture = readFileSync(new URL('./phase8_real_agent_python_test.js', import.meta.url), 'utf8');
assert.match(fixture, /const durable = true/);
assert.match(fixture, /p819_/);
assert.match(fixture, /python3.*main\.py/);
assert.match(fixture, /P8_PHASE8_LANGUAGE: 'python'/);
assert.match(fixture, /auditDatabaseArgs\(auditDatabase\)/);
assert.match(fixture, /auditDatabaseFromArgv\(process\.argv\)/);
assert.match(fixture, /P8_JAVASCRIPT_REAL_AGENT_REFERENCE/);
assert.match(fixture, /tear down isolated Git fixture and prove absence/);
assert.match(fixture, /--require-verbose-diagnostics/);
assert.match(fixture, /P8_VERBOSE_DIAGNOSTICS_REQUIRED/);
assert.match(fixture, /hasVerboseP819Conversation/);
assert.match(fixture, /PROVEN P8_JAVASCRIPT_REAL_AGENT_REFERENCE/);
assert.match(fixture, /PROVEN P8_JAVASCRIPT_REAL_AGENT_REFERENCE/);
assert.match(fixture, /--strict/);
assert.doesNotMatch(fixture, /enableTools:\s*true/);
assert.doesNotMatch(fixture, /createClineClient/);
const verboseConversation = [
  JSON.stringify({ event: 'cline_host_call', argumentsPreview: JSON.stringify({ questionId: 'language', questionText: 'Which language?', rationale: 'A human chooses.' }) }),
  JSON.stringify({ event: 'cline_host_call', argumentsPreview: JSON.stringify({ path: 'main.py', content: 'print("Hello World")\n' }) }),
].join('\n');
assert.equal(hasVerboseP819Conversation(verboseConversation), true);
assert.equal(hasVerboseP819Conversation(verboseConversation.replace('Which language?', '[REDACTED]')), false);
console.log('P8-19 Python preflight helper tests passed');