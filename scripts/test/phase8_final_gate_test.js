#!/usr/bin/env node
/** P8-20 fail-closed Phase 08 matrix/manifest/promotion gate. */
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { validateCurrentLiveEvidence } from '../live_audit_evidence.js';

const strict = process.argv.includes('--strict');
const matrixPath = '.docs/workflows/sdlc/phases/08/audit-matrix.md';
const manifestPath = 'scripts/test/audit-manifest.json';
const matrix = readFileSync(matrixPath, 'utf8');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const results = new Map();
function step(id, title, passed, detail = '') { results.set(id, passed); console.log(`${passed ? 'PASS' : 'FAIL'} ${id}: ${title}${detail ? ` (${detail})` : ''}`); }
function phase8Rows(markdown) {
  return [...markdown.matchAll(/^\| `(?<rule>workflow\.phase8\.[^`]+)` \|[^|]*\| (?<basis>[^|]+) \|[^|]*\|[^|]*\| (?<evidence>[^|]+) \|$/gm)].map(({ groups }) => ({ rule: groups.rule, basis: groups.basis.trim(), evidence: groups.evidence.trim(), owner: groups.evidence.match(/owner `([^`]+)`/)?.[1] ?? null, status: /\bImplemented\b/.test(groups.evidence) ? 'implemented' : /\bPartial executable\b/.test(groups.evidence) ? 'partial' : /\bPlanned\b/.test(groups.evidence) ? 'planned' : 'unknown' }));
}
const rows = phase8Rows(matrix);
const rowByRule = new Map(rows.map((row) => [row.rule, row]));
let liveEvidence;
let liveEvidenceError;
if (process.env.LIVE_AUDIT_RUN_ID && process.env.LIVE_AUDIT_EVIDENCE_FILE) {
  try {
    liveEvidence = validateCurrentLiveEvidence(process.env.LIVE_AUDIT_EVIDENCE_FILE, {
      runId: process.env.LIVE_AUDIT_RUN_ID,
      requiredOwners: ['audit.phase8-real-agent-javascript', 'audit.phase8-real-agent-python'],
      allowAdditionalOwners: true,
    });
  } catch (error) {
    liveEvidenceError = error instanceof Error ? error.message : String(error);
  }
}
console.log('P8-20 Phase 08 final gate');
console.log('Scope: matrix/manifest ownership, row evidence status, live-provider visibility, and fail-closed promotion.');
console.log('Non-goals: implementing missing runtime behavior, simulating live agents, or promoting deferred transport/session/fleet/deployment scope.');

const requiredRules = ['workflow.phase8.host-observation', 'workflow.phase8.runner-disposition', 'workflow.phase8.independent-review-dispatch', 'workflow.phase8.real-agent-javascript', 'workflow.phase8.real-agent-python', 'workflow.phase8.final-gate'];
step('H1', 'Phase 08 matrix declares all six requested rows with parsed ownership/status', requiredRules.every((rule) => rowByRule.has(rule) && rowByRule.get(rule).owner && rowByRule.get(rule).status !== 'unknown'));
const requiredOwners = ['audit.phase8-observed-execution', 'audit.phase8-runner-disposition', 'audit.phase8-review-dispatch', 'audit.phase8-real-agent-javascript', 'audit.phase8-real-agent-python', 'audit.phase8-final-gate'];
step('H2', 'manifest registers dedicated P8-15 through P8-20 executable owners', requiredOwners.every(id => manifest.audits.some(audit => audit.id === id)) && requiredRules.every((rule) => manifest.audits.some((audit) => audit.matrixRuleIds?.includes(rule))));
const checker = spawnSync(process.execPath, ['scripts/check_audit_matrix_coverage.js'], { encoding: 'utf8' });
step('B1', 'matrix/manifest coverage checker passes', checker.status === 0, checker.status === 0 ? 'Phase 01–08 coverage passed' : `${checker.stderr}`.trim().slice(0, 240));
step('B2', 'implemented P8-15 through P8-17 and P8-20 rows are marked implemented', ['workflow.phase8.host-observation', 'workflow.phase8.runner-disposition', 'workflow.phase8.independent-review-dispatch', 'workflow.phase8.final-gate'].every((rule) => rowByRule.get(rule)?.status === 'implemented'));
step('B3', 'all required Phase 08 rows are implemented before promotion', requiredRules.every((rule) => rowByRule.get(rule)?.status === 'implemented'));
const javascriptReceipt = liveEvidence?.receipts.find((receipt) => receipt.ownerId === 'audit.phase8-real-agent-javascript');
const pythonReceipt = liveEvidence?.receipts.find((receipt) => receipt.ownerId === 'audit.phase8-real-agent-python');
step('N1', 'JavaScript live-provider evidence and event log are recorded independently', Boolean(javascriptReceipt?.eventLog), javascriptReceipt ? `run=${javascriptReceipt.sessionId}` : `${liveEvidenceError ? `${liveEvidenceError}; ` : ''}P8_LIVE_JAVASCRIPT_RUN_ID/P8_LIVE_JAVASCRIPT not supplied`);
step('N2', 'Python live-provider evidence and event log are recorded independently', Boolean(pythonReceipt?.eventLog), pythonReceipt ? `run=${pythonReceipt.sessionId}` : `${liveEvidenceError ? `${liveEvidenceError}; ` : ''}P8_LIVE_PYTHON_RUN_ID/P8_LIVE_PYTHON not supplied`);
step('N3', 'direct prototype is not promoted as Phase 08 evidence', !matrix.includes('automation/interactive_hello_world.js is Phase 08 evidence'));
step('T1', 'no unexpected live fixture marker is required by offline gate', !existsSync('/tmp/vector-phase8-live-success.marker'), 'offline gate does not manufacture live evidence');
const promotion = [...results.values()].every(Boolean);
console.log(`${promotion ? 'PROMOTED' : 'NOT PROMOTED'} PHASE_08 [${[...results.keys()].join(', ')}]`);
if (strict && !promotion) process.exit(1);