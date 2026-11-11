#!/usr/bin/env node
/** P8-19 strict owner for the independent durable Python variant of the P8-18 composition. */
import { spawnSync } from 'node:child_process';
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';
import { readDefaultProviderSettings, readExplicitLiveProviderSettings } from '../../automation/lib/sdk_loader.js';
import { hasVerboseP819Conversation } from './phase8_real_agent_javascript_fixture.mjs';
import { readLiveAuditLedger } from '../live_audit_evidence.js';

const strict = process.argv.includes('--strict');
const auditDatabase = auditDatabaseFromArgv(process.argv);
const live = true;
const durable = true;
const verboseDiagnosticProof = process.argv.includes('--require-verbose-diagnostics');
const durableMarker = true;
const LIVE_MODEL_ID = 'openai/gpt-5.6-luna';
const settings = readDefaultProviderSettings();
const steps = new Map();
const namespacePattern = /^p819_[a-z0-9]{12}$/;

function step(id, title, operation, check, expectedBlocked = false) {
  let value; let error;
  try { value = operation(); } catch (caught) { error = caught; }
  const passed = expectedBlocked ? Boolean(error) && check(undefined, error) : !error && check(value, undefined);
  steps.set(id, passed);
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id}: ${title}${error ? ` (${safeError(error)})` : ''}`);
  return value;
}

console.log('P8-19 real-agent Python audit mode=live');
console.log('Scope: independent p819 durable Workflow/SDLC composition with a human Python answer, restricted main.py host tool, python3 observation, candidate receipts, independent review, and teardown.');
console.log('Non-goals: direct SDK smoke-test authority, JavaScript evidence reuse, expanded language support, merge/push/deploy, transcript persistence, or promotion from finishReason alone.');

step('H1', 'validate exact Python package contract and explicit provider configuration shape', () => ({ language: 'python', file: 'main.py', command: 'python3', args: ['main.py'], namespacePattern: namespacePattern.source, providerConfigured: Boolean(settings.providerId), modelConfigured: Boolean(LIVE_MODEL_ID), apiKeyConfigured: Boolean(settings.apiKey) }), (value) => value.language === 'python' && value.file === 'main.py' && value.command === 'python3' && JSON.stringify(value.args) === JSON.stringify(['main.py']) && value.namespacePattern.includes('p819_') && value.providerConfigured && value.modelConfigured && value.apiKeyConfigured);
step('H2', 'require explicit live provider configuration for the unconditional owner', () => { if (!hasExplicitLiveProviderSettings()) throw new Error('P8_EXPLICIT_LIVE_PROVIDER_REQUIRED'); return { live, durableMarker, durable, modelId: LIVE_MODEL_ID }; }, (value) => value.live && value.durableMarker && value.durable && value.modelId === LIVE_MODEL_ID);
step('H3', 'require explicit verbose diagnostic mode only when requested', () => { if (!verboseDiagnosticProof) return { required: false, verbose: process.env.VECTOR_CLINE_DIAGNOSTICS === 'verbose' }; if (process.env.VECTOR_CLINE_DIAGNOSTICS !== 'verbose') throw new Error('P8_VERBOSE_DIAGNOSTICS_REQUIRED'); return { required: true, verbose: true }; }, (value) => !value.required || value.verbose);

let child;
if (steps.get('H1') && steps.get('H2')) {
  child = step('B1', 'run the independent p819 durable Python Workflow/SDLC composition', () => spawnSync(process.execPath, ['--import', 'tsx', 'scripts/test/phase8_real_agent_javascript_test.js', '--strict', ...auditDatabaseArgs(auditDatabase)], { cwd: process.cwd(), env: { ...process.env, P8_PHASE8_LANGUAGE: 'python' }, encoding: 'utf8', timeout: 180_000 }), (value) => value.status === 0 && /P8-19 real-agent Python audit namespace=p819_[a-z0-9]{12}/.test(value.stdout) && /PROVEN P8_JAVASCRIPT_REAL_AGENT_REFERENCE \[C2_COMPLETE, C3_COMPLETE, C4_COMPLETE, C5_COMPLETE, C6_COMPLETE\]/.test(value.stdout) && ['C2-B1', 'C2-B2', 'C2-B3', 'C2-N1', 'C3-B1', 'C3-B2', 'C3-B3', 'C3-B4', 'C4-B1', 'C4-B2', 'C4-B3', 'C4-B4', 'C5-B1', 'C5-B2', 'C5-B3', 'C5-B4', 'C5-B5', 'C5-N1'].every((id) => new RegExp(`PASS ${id}:`).test(value.stdout)));
  console.log(child?.stdout ?? '');
  if (child?.stderr) console.error(child.stderr);
} else {
  console.log('BLOCKED B1: Python durable live composition prerequisites are not satisfied.');
  steps.set('B1', false);
}

const teardown = child?.stdout ?? '';
const verboseEvidence = child?.stdout ?? '';
let evidenceReceipt;
if (steps.get('B1') && process.env.LIVE_AUDIT_RUN_ID && process.env.LIVE_AUDIT_EVIDENCE_FILE) {
  try {
    const ledger = readLiveAuditLedger(process.env.LIVE_AUDIT_EVIDENCE_FILE, process.env.LIVE_AUDIT_RUN_ID);
    evidenceReceipt = ledger.receipts.find((receipt) => receipt.ownerId === 'audit.phase8-real-agent-python');
  } catch (error) {
    console.error(`FAIL E1: validate current Python live evidence receipt (${safeError(error)})`);
  }
}
steps.set('E1', Boolean(evidenceReceipt?.status === 'passed' && evidenceReceipt.evidenceKind === 'p8-python-live' && evidenceReceipt.providerBacked === true));
console.log(`${steps.get('E1') ? 'PASS' : 'FAIL'} E1: validate current-run Python live evidence receipt`);
steps.set('V1', !verboseDiagnosticProof || Boolean(steps.get('B1')) && hasVerboseP819Conversation(verboseEvidence) && !verboseEvidence.includes(settings.apiKey ?? 'P8_NO_API_KEY'));
if (verboseDiagnosticProof) console.log(`${steps.get('V1') ? 'PASS' : 'FAIL'} V1: show bounded clarification and Python content diagnostics without configured API key leakage`);
steps.set('T1', child?.status === 0 && /PASS T1: tear down isolated Git fixture and prove absence/.test(teardown));
console.log(`${steps.get('T1') ? 'PASS' : 'BLOCKED'} T1: prove Python durable subprocess and isolated Git teardown`);
const required = ['H1', 'H2', 'H3', 'B1', ...(verboseDiagnosticProof ? ['V1'] : []), 'T1', 'E1'];
for (const [id, evidence] of Object.entries({ PYTHON_DURABLE_REAL_AGENT: required, PYTHON_SUCCESSOR_EXECUTION_REVIEW: ['B1'], PYTHON_LIVE_TEARDOWN: ['T1'] })) console.log(`${evidence.every((stepId) => steps.get(stepId)) ? 'PROVEN' : 'NOT PROVEN'} ${id} [${evidence.join(', ')}]`);
if (strict && !required.every((stepId) => steps.get(stepId))) process.exit(1);

function hasExplicitLiveProviderSettings(env = process.env) { try { readExplicitLiveProviderSettings(env); return true; } catch { return false; } }
function safeError(error) { return String(error?.message ?? error).replace(/(?:password|secret|token|api[_-]?key)\s*[=:]\s*\S+/gi, '[REDACTED]').slice(0, 240); }