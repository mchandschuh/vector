#!/usr/bin/env node
import assert from 'node:assert/strict';
import { resolveLiveAuditExecution, sanitizeBaseEnvironment, validateLiveMetadata } from './live_audit_runner.js';

const audit = {
  id: 'audit.phase8-real-agent-javascript',
  liveEnvironmentNames: ['CLINE_PROVIDER', 'CLINE_API_KEY'],
};

const sourceEnvironment = { P8_CLINE_PROVIDER: 'legacy-provider', P8_CLINE_MODEL: 'legacy-model', P8_CLINE_API_KEY: 'legacy-secret', CLINE_PROVIDER: 'provider', CLINE_API_KEY: 'secret', SAFE_VALUE: 'kept' };
assert.deepEqual(sanitizeBaseEnvironment(sourceEnvironment), { SAFE_VALUE: 'kept' });
assert.deepEqual(resolveLiveAuditExecution(audit, { allowLiveAgents: false, runId: 'run', evidenceFile: '/tmp/evidence.json', sourceEnvironment, baseEnvironment: sourceEnvironment }), { args: [], environment: { SAFE_VALUE: 'kept' } });
assert.deepEqual(resolveLiveAuditExecution(audit, { allowLiveAgents: true, runId: 'run-1', evidenceFile: '/tmp/evidence.json', sourceEnvironment, baseEnvironment: sourceEnvironment }), {
  args: [],
  environment: { SAFE_VALUE: 'kept', LIVE_AUDIT_RUN_ID: 'run-1', LIVE_AUDIT_EVIDENCE_FILE: '/tmp/evidence.json', LIVE_AUDIT_EVENT_LOG_FILE: '/tmp/run-1-audit.phase8-real-agent-javascript-events.jsonl', LIVE_AUDIT_EVENT_LOG_METADATA_FILE: '/tmp/run-1-audit.phase8-real-agent-javascript-events.jsonl.meta.json', CLINE_PROVIDER: 'provider', CLINE_API_KEY: 'secret' },
});
assert.throws(() => validateLiveMetadata({ liveArgs: ['--run-live', ''] }, audit.id), /liveArgs/);
assert.throws(() => validateLiveMetadata({ liveEnvironment: { P8_CLINE_API_KEY: 'not-a-secret' } }, audit.id), /unsafe name/);
assert.throws(() => validateLiveMetadata({ liveEnvironmentNames: ['P8_CLINE_PROVIDER'] }, audit.id), /undeclared or unsafe/);
assert.throws(() => validateLiveMetadata({ liveEnvironment: { LIVE_AUDIT_RUN_ID: 'override' } }, audit.id), /unsafe name/);
assert.throws(() => validateLiveMetadata({ liveEnvironmentNames: ['UNKNOWN_SECRET'] }, audit.id), /undeclared or unsafe/);
assert.throws(() => resolveLiveAuditExecution(audit, { allowLiveAgents: true, runId: 'run', evidenceFile: 'relative.json' }), /EVIDENCE_FILE_REQUIRED/);
console.log('Live aggregate runner contract tests passed');