#!/usr/bin/env node

/**
 * Runs the checked-in operator-audit manifest in deterministic order.
 * Arguments are forwarded only after validating each audit supports the requested mode.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { preflightAggregateAudits, testDatabaseEnvironment } from './testDatabaseBootstrap.js';
import { classifyAggregateAuditOutcome } from './aggregate_audit_classification.js';
import { resolveLiveAuditExecution, validateLiveMetadata } from './live_audit_runner.js';
import { auditDatabaseArgs, parseAuditDatabaseArgs } from './auditConfiguration.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TEST_DIRECTORY = join(ROOT, 'scripts', 'test');
const MANIFEST_PATH = join(TEST_DIRECTORY, 'audit-manifest.json');
const forwardedArgs = process.argv.slice(2);
const checkOnly = forwardedArgs.includes('--check');
const summaryJson = forwardedArgs.includes('--summary-json');
let auditDatabase;
if (!checkOnly) {
  try { auditDatabase = parseAuditDatabaseArgs(forwardedArgs); } catch (error) { fail(`Aggregate-audit database configuration failed: ${error instanceof Error ? error.message : String(error)}`); }
}
const modeFlags = forwardedArgs.filter((arg) => arg === '--strict' || arg === '--report');
if (modeFlags.length > 1) fail('Use at most one audit mode: --strict or --report.');
const aggregateFlags = forwardedArgs.filter((arg) => arg === '--allow-live-agents');
const databaseArgNames = new Set(['--db-host', '--db-port', '--db-name', '--db-user', '--db-password', '--db-ssl', '--no-db-ssl']);
const unknownFlags = forwardedArgs.filter((arg, index) => {
  if (databaseArgNames.has(arg) || [...databaseArgNames].some((name) => arg.startsWith(`${name}=`))) return false;
  if (index > 0 && databaseArgNames.has(forwardedArgs[index - 1]) && !['--db-ssl', '--no-db-ssl'].includes(forwardedArgs[index - 1])) return false;
  return !['--check', '--summary-json', '--strict', '--report', '--allow-live-agents'].includes(arg);
});
if (unknownFlags.length > 0) fail(`Unsupported aggregate option(s): ${unknownFlags.join(', ')}`);
const requestedMode = modeFlags[0] === '--strict' ? 'strict' : modeFlags[0] === '--report' ? 'report' : 'default';
const allowLiveAgents = aggregateFlags.length > 0;
const liveRunId = allowLiveAgents ? (process.env.LIVE_AUDIT_RUN_ID || `audit-live-${Date.now()}-${process.pid}-${randomUUID().replaceAll('-', '').slice(0, 12)}`) : undefined;
const liveEvidenceFile = liveRunId ? (process.env.LIVE_AUDIT_EVIDENCE_FILE || `/tmp/${liveRunId}-evidence.json`) : undefined;

let manifest;
try { manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')); } catch (error) { fail(`Cannot parse ${MANIFEST_PATH}: ${error instanceof Error ? error.message : String(error)}`); }
const auditScripts = readdirSync(TEST_DIRECTORY, { withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith('.js'))
  .map((entry) => entry.name)
  .sort();
const manifestAudits = Array.isArray(manifest?.audits) ? manifest.audits : [];
const manifestScripts = manifestAudits.map((audit) => audit?.script).filter((script) => typeof script === 'string').sort();
const validationErrors = validateManifest(manifestAudits, auditScripts, manifestScripts);
if (validationErrors.length > 0) fail(`Audit manifest validation failed:\n${validationErrors.map((error) => `- ${error}`).join('\n')}`);

if (auditScripts.length === 0) {
  fail(`No audit scripts found in ${TEST_DIRECTORY}`);
}

const disabledAudits = manifestAudits.filter((audit) => audit.aggregateEnabled === false);
const selectedAudits = manifestAudits.filter((audit) => audit.aggregateEnabled !== false && (audit.aggregateMode !== 'live' || allowLiveAgents));
console.log(`Audit manifest v${manifest.version}: ${selectedAudits.length} selected audit(s) of ${manifestAudits.length}, disabled=${disabledAudits.length}, mode=${requestedMode}, live-agents=${allowLiveAgents ? 'enabled' : 'disabled'}.`);
for (const audit of selectedAudits) console.log(`- ${audit.id} :: ${audit.type} :: ${audit.script} :: ${audit.invariantIds.length} invariant(s)`);
for (const audit of disabledAudits) console.log(`- DISABLED ${audit.id} :: ${audit.script} :: ${audit.aggregateDisabledComment}`);
if (checkOnly) {
  const modeErrors = unsupportedModeErrors(selectedAudits, requestedMode);
  if (modeErrors.length > 0) fail(`Audit mode validation failed:\n${modeErrors.map((error) => `- ${error}`).join('\n')}`);
  printSummary(selectedAudits.map((audit) => ({ id: audit.id, script: audit.script, status: 'blocked', detail: 'not executed (--check)' })), requestedMode, true, disabledAudits);
  console.log('Audit manifest validation passed. No audits were executed (--check).');
  process.exit(0);
}

const configuredTestDatabase = testDatabaseEnvironment(auditDatabase);
if ('error' in configuredTestDatabase) fail(`Aggregate-audit database preflight failed: ${configuredTestDatabase.error}\nRemediation: npm run prepare:test-db`);
const bootstrap = preflightAggregateAudits({ database: auditDatabase, cliArgs: auditDatabaseArgs(auditDatabase) });
if (!bootstrap.ready) fail(`Aggregate-audit database '${bootstrap.database}' is not ready: ${bootstrap.reason}\nRemediation: ${bootstrap.remediation}`);
console.log(`Aggregate-audit database '${bootstrap.database}' passed read-only bootstrap preflight.`);

console.log(`Running ${selectedAudits.length} audit script(s) from scripts/test${forwardedArgs.length ? ` with ${forwardedArgs.filter((arg) => arg !== '--check').join(' ')}` : ''}.`);

const outcomes = [];
for (const audit of selectedAudits) {
  if (!audit.supportedModes.includes(requestedMode)) {
    const detail = `manifest declares ${requestedMode} mode unsupported`;
    outcomes.push({ id: audit.id, script: audit.script, status: 'blocked', detail });
    console.error(`BLOCKED ${audit.id}: ${detail}.`);
    continue;
  }
  console.log(`\n${'='.repeat(110)}\nRunning ${audit.id} (${audit.type}) :: ${audit.script}`);
  const liveExecution = resolveLiveAuditExecution(audit, { allowLiveAgents, runId: liveRunId, evidenceFile: liveEvidenceFile, sourceEnvironment: process.env, baseEnvironment: configuredTestDatabase.environment });
  const result = spawnSync(process.execPath, [...(audit.nodeArgs ?? []), join(TEST_DIRECTORY, audit.script), ...liveExecution.args, ...auditDatabaseArgs(auditDatabase), ...forwardedArgs.filter((arg) => !arg.startsWith('--db-') && arg !== '--no-db-ssl' && arg !== '--check' && arg !== '--summary-json')], {
    cwd: ROOT,
    encoding: 'utf8',
    env: liveExecution.environment,
  });
  process.stdout.write(result.stdout ?? '');
  process.stderr.write(result.stderr ?? '');

  outcomes.push({ id: audit.id, script: audit.script, ...classifyAggregateAuditOutcome(audit, result) });
}

const summary = printSummary(outcomes, requestedMode, false, disabledAudits);
if (summary.failed > 0 || (requestedMode === 'strict' && summary.blocked > 0)) {
  process.exit(1);
}

console.log(`\nAll ${manifestAudits.length} manifest audit script(s) passed.`);

function validateManifest(audits, discoveredScripts, listedScripts) {
  const errors = [];
  if (manifest?.version !== 1) errors.push('manifest.version must be 1.');
  if (audits.length === 0) errors.push('manifest.audits must contain at least one audit.');
  const ids = new Set(); const scripts = new Set();
  for (const audit of audits) {
    if (!audit || typeof audit !== 'object') { errors.push('each manifest audit must be an object.'); continue; }
    if (typeof audit.id !== 'string' || !audit.id) errors.push('each audit requires a non-empty id.');
    else if (ids.has(audit.id)) errors.push(`duplicate audit id '${audit.id}'.`); else ids.add(audit.id);
    if (typeof audit.script !== 'string' || !audit.script.endsWith('.js')) errors.push(`audit '${audit.id ?? '<unknown>'}' requires a .js script.`);
    else if (scripts.has(audit.script)) errors.push(`duplicate audit script '${audit.script}'.`); else scripts.add(audit.script);
    if (!['operational', 'static', 'contract-only'].includes(audit.type)) errors.push(`audit '${audit.id ?? '<unknown>'}' has invalid type.`);
    if (audit.nodeArgs !== undefined && (!Array.isArray(audit.nodeArgs) || !audit.nodeArgs.every((arg) => typeof arg === 'string' && arg.length > 0))) errors.push(`audit '${audit.id ?? '<unknown>'}' nodeArgs must be non-empty strings.`);
    try { validateLiveMetadata(audit, audit.id ?? '<unknown>'); } catch (error) { errors.push(error.message); }
    if (audit.aggregateMode !== undefined && !['default', 'live'].includes(audit.aggregateMode)) errors.push(`audit '${audit.id ?? '<unknown>'}' aggregateMode must be default or live.`);
    if (audit.aggregateEnabled === false && (typeof audit.aggregateDisabledComment !== 'string' || audit.aggregateDisabledComment.length === 0)) errors.push(`audit '${audit.id ?? '<unknown>'}' disabled aggregate owner requires aggregateDisabledComment.`);
    if (audit.aggregateMode === 'live' && audit.liveOwner !== true) errors.push(`audit '${audit.id ?? '<unknown>'}' live aggregate owner must declare liveOwner=true.`);
    if (!Array.isArray(audit.supportedModes) || !audit.supportedModes.includes('default')) errors.push(`audit '${audit.id ?? '<unknown>'}' must support default mode.`);
    if (!Array.isArray(audit.invariantIds) || audit.invariantIds.length === 0 || !audit.invariantIds.every((id) => typeof id === 'string' && id.length > 0)) errors.push(`audit '${audit.id ?? '<unknown>'}' requires non-empty invariantIds.`);
    if (!Array.isArray(audit.matrixRuleIds) || !audit.matrixRuleIds.every((id) => typeof id === 'string')) errors.push(`audit '${audit.id ?? '<unknown>'}' requires matrixRuleIds.`);
    if (!Array.isArray(audit.nonGoals) || !audit.nonGoals.every((goal) => typeof goal === 'string')) errors.push(`audit '${audit.id ?? '<unknown>'}' requires nonGoals.`);
    const classification = audit.aggregateFailureClassification;
    const validMarkers = Array.isArray(classification?.markers) && classification.markers.length > 0 && classification.markers.every((marker) => typeof marker === 'string' && marker.length > 0);
    const validMarkerGroups = Array.isArray(classification?.markerGroups) && classification.markerGroups.length > 0 && classification.markerGroups.every((group) => Array.isArray(group) && group.length > 0 && group.every((marker) => typeof marker === 'string' && marker.length > 0));
    if (classification !== undefined && (classification?.status !== 'blocked'
      || typeof classification.reasonCode !== 'string' || classification.reasonCode.length === 0
      || typeof classification.reason !== 'string' || classification.reason.length === 0
      || (!validMarkers && !validMarkerGroups))) {
      errors.push(`audit '${audit.id ?? '<unknown>'}' aggregateFailureClassification must declare blocked status, reasonCode, reason, and markers/markerGroups.`);
    }
  }
  for (const script of discoveredScripts) if (!listedScripts.includes(script)) errors.push(`discovered audit '${script}' is missing from the manifest.`);
  for (const script of listedScripts) if (!discoveredScripts.includes(script)) errors.push(`manifest audit script '${script}' does not exist in scripts/test.`);
  return errors;
}

function unsupportedModeErrors(audits, mode) {
  return audits.filter((audit) => !audit.supportedModes.includes(mode)).map((audit) => `audit '${audit.id}' does not support ${mode} mode.`);
}

function printSummary(outcomes, mode, check, disabledAudits = []) {
  const summary = {
    total: outcomes.length,
    passed: outcomes.filter((outcome) => outcome.status === 'passed').length,
    failed: outcomes.filter((outcome) => outcome.status === 'failed').length,
    blocked: outcomes.filter((outcome) => outcome.status === 'blocked').length,
    disabled: disabledAudits.length,
    mode,
    checkOnly: check,
    exitCode: check ? 0 : (outcomes.some((outcome) => outcome.status === 'failed') || (mode === 'strict' && outcomes.some((outcome) => outcome.status === 'blocked')) ? 1 : 0),
    audits: outcomes,
  };
  console.log(`\n${'='.repeat(110)}\nAggregate audit summary`);
  console.log(`Total: ${summary.total}; passed: ${summary.passed}; failed: ${summary.failed}; blocked: ${summary.blocked}; overall exit: ${summary.exitCode}.`);
  console.log(`Disabled aggregate owners: ${summary.disabled}.`);
  for (const audit of disabledAudits) console.log(`- DISABLED ${audit.id} (${audit.script}): ${audit.aggregateDisabledComment}`);
  for (const outcome of outcomes.filter((entry) => entry.status !== 'passed')) {
    console.log(`- ${outcome.status.toUpperCase()} ${outcome.id} (${outcome.script}): ${outcome.detail}${outcome.firstFailingStep ? `; first failing step: ${outcome.firstFailingStep}` : ''}`);
  }
  if (summaryJson) console.log(`AUDIT_SUMMARY_JSON=${JSON.stringify(summary)}`);
  return summary;
}

function fail(message) { console.error(message); process.exit(1); }
