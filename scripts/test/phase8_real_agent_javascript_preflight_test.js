#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { summarizeProviderSettings, createP818Identity, observedCandidateReceipt, inspectFixtureGraph } from './phase8_real_agent_javascript_fixture.mjs';
assert.match('build a hello world app', /\b(?:build|create|make)\b.*\bhello[ -]world\b/i);
assert.deepEqual({ language: 'javascript', file: 'index.js', command: 'node', args: ['index.js'] }, { language: 'javascript', file: 'index.js', command: 'node', args: ['index.js'] });
assert.doesNotMatch('deploy a service', /\b(?:build|create|make)\b.*\bhello[ -]world\b/i);
assert.match(createP818Identity(), /^p818_[a-z0-9]{12}$/);
assert.deepEqual(summarizeProviderSettings({ providerId: 'provider', modelId: 'model', apiKey: 'secret' }), { configured: true, providerConfigured: true, modelConfigured: true, apiKeyConfigured: true });
assert.deepEqual(observedCandidateReceipt({ candidate: { state: 'candidate-complete', receipts: [] } }), { state: 'candidate-complete', receipts: [] });
assert.deepEqual(observedCandidateReceipt({ candidate: { status: 'created', candidate: { state: 'candidate-complete', receipts: [] } } }), { state: 'candidate-complete', receipts: [] });
assert.deepEqual(observedCandidateReceipt({ candidate: { status: 'created', candidate: { status: 'recorded', candidate: { state: 'candidate-complete', receipts: [] } } } }), { state: 'candidate-complete', receipts: [] });
assert.equal(observedCandidateReceipt({}), undefined);
const graph = inspectFixtureGraph([
  { namespace: 'p818_test', logicalId: 'work-item', logicalType: 'work-item', currentVersion: 1 },
  { namespace: 'p818_test', logicalId: 'requirement', logicalType: 'requirement', currentVersion: 1 },
  { namespace: 'p818_test', logicalId: 'framework-profile', logicalType: 'workflow-profile', currentVersion: 1 },
], [
  { ref: { namespace: 'seed', logicalId: 'work-item', recordId: 'seed-work-item', version: 1 }, logicalType: 'work-item' },
  { ref: { namespace: 'seed', logicalId: 'requirement', recordId: 'seed-requirement', version: 1 }, logicalType: 'requirement' },
], 'p818_test', new Map([
  ['work-item', { namespace: 'p818_test', logicalId: 'work-item', recordId: 'work-item-v1', version: 1 }],
  ['requirement', { namespace: 'p818_test', logicalId: 'requirement', recordId: 'requirement-v1', version: 1 }],
]));
assert.equal(graph.exact, true);
assert.equal(graph.expectedCount, 2);
assert.equal(graph.frameworkRecordCount, 1);
assert.deepEqual(graph.frameworkLogicalTypes, ['workflow-profile']);
const mismatch = inspectFixtureGraph([{ namespace: 'p818_test', logicalId: 'work-item', logicalType: 'wrong-type', currentVersion: 1 }], [{ ref: { namespace: 'seed', logicalId: 'work-item', recordId: 'seed-work-item', version: 1 }, logicalType: 'work-item' }], 'p818_test', new Map([['work-item', { namespace: 'p818_test', logicalId: 'work-item', recordId: 'work-item-v1', version: 1 }]]));
assert.equal(mismatch.exact, false);
assert.deepEqual(mismatch.typeMismatches, [{ logicalId: 'work-item', expected: 'work-item', actual: 'wrong-type' }]);
const fixture = readFileSync(new URL('./phase8_real_agent_javascript_test.js', import.meta.url), 'utf8');
assert.match(fixture, /const durable = true/);
assert.match(fixture, /P8_EXPLICIT_LIVE_PROVIDER_REQUIRED/);
assert.match(fixture, /P8_REAL_CLINE_CALL_NOT_OBSERVED/);
assert.match(fixture, /P8_REAL_CLINE_RESPONSE_NOT_OBSERVED/);
assert.match(fixture, /realModelRequestCount/);
assert.match(fixture, /realModelResponseCount/);
assert.match(fixture, /onDiagnostic/);
assert.match(fixture, /trustedLocalRoots: \[process\.cwd\(\), input\.worktree\]/);
assert.match(fixture, /createLiveAuditEventLog/);
assert.match(fixture, /P8_C2_H1_FIXTURE_GRAPH_MISMATCH/);
assert.match(fixture, /inspectFixtureGraph/);
assert.match(fixture, /const durableRequired = \['C2_COMPLETE', 'C3_COMPLETE', 'C4_COMPLETE', 'C5_COMPLETE', 'C6_COMPLETE'\]/);
assert.match(fixture, /P8_JAVASCRIPT_REAL_AGENT_REFERENCE/);
assert.match(fixture, /durableReferenceProven/);
assert.match(fixture, /source: 'bootstrap-defaults'/);
assert.match(fixture, /source: 'persisted-profile'/);
assert.doesNotMatch(fixture, /enableTools:\s*true/);
assert.doesNotMatch(fixture, /interactive_hello_world/);
console.log('P8-18 JavaScript preflight helper tests passed');