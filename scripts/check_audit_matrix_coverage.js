#!/usr/bin/env node

/**
 * Verifies that the normative Phase 1–9 audit matrices and executable audit manifest
 * agree on rule ownership. The matrix remains authoritative for rule status; the
 * manifest is authoritative for executable audit ownership.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const defaultMatrixPaths = [
  join(root, '.docs', 'workflows', 'sdlc', 'phases', '01', 'audit-matrix.md'),
  join(root, '.docs', 'workflows', 'sdlc', 'phases', '02', 'audit-matrix.md'),
  join(root, '.docs', 'workflows', 'sdlc', 'phases', '03', 'audit-matrix.md'),
  join(root, '.docs', 'workflows', 'sdlc', 'phases', '04', 'audit-matrix.md'),
  join(root, '.docs', 'workflows', 'sdlc', 'phases', '05', 'audit-matrix.md'),
  join(root, '.docs', 'workflows', 'sdlc', 'phases', '06', 'audit-matrix.md'),
  join(root, '.docs', 'workflows', 'sdlc', 'phases', '07', 'audit-matrix.md'),
  join(root, '.docs', 'workflows', 'sdlc', 'phases', '08', 'audit-matrix.md'),
  join(root, '.docs', 'workflows', 'sdlc', 'phases', '09', 'audit-matrix.md'),
];
const { matrixPaths, manifestPath, onlyRuleIds } = parseArguments(process.argv.slice(2));

const matrices = matrixPaths.map((path) => ({ path, markdown: readFileSync(path, 'utf8') }));
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const rules = matrices.flatMap(({ path, markdown }) => parseMatrixRules(markdown, path))
  .filter((rule) => onlyRuleIds.length === 0 || onlyRuleIds.includes(rule.id));
const audits = Array.isArray(manifest.audits) ? manifest.audits : [];
const manifestOwners = new Map();

for (const audit of audits) {
  for (const ruleId of audit.matrixRuleIds ?? []) {
    if (onlyRuleIds.length > 0 && !onlyRuleIds.includes(ruleId)) continue;
    const owners = manifestOwners.get(ruleId) ?? [];
    owners.push(audit.id);
    manifestOwners.set(ruleId, owners);
  }
}

const unknownManifestRules = [...manifestOwners.keys()].filter((ruleId) => !rules.some((rule) => rule.id === ruleId));
const implementedWithoutAudit = rules.filter((rule) => rule.status === 'implemented' && !manifestOwners.has(rule.id));
const implementedTemporalMappingErrors = rules
  .filter((rule) => rule.phase === '03' && rule.status === 'implemented')
  .flatMap((rule) => temporalMappingErrors(rule, manifestOwners.get(rule.id) ?? [], audits));
const incompleteRuleMetadata = rules.filter((rule) => !rule.owner || !rule.queryBasis || !rule.severityTiming || !rule.resultShape || !rule.evidence);
const statusCounts = countBy(rules, (rule) => rule.status);

console.log('Phase 1–9 Audit-Matrix Coverage Check');
console.log(`Matrices: ${matrixPaths.map(relative).join(', ')}`);
console.log(`Manifest: ${relative(manifestPath)}`);
console.log(`Rules discovered: ${rules.length}`);
console.log(`Status counts: implemented=${statusCounts.implemented ?? 0}, partial=${statusCounts.partial ?? 0}, planned=${statusCounts.planned ?? 0}, artifact-only=${statusCounts['artifact-only'] ?? 0}`);

for (const rule of rules) {
  const owners = manifestOwners.get(rule.id) ?? [];
  console.log(`${rule.status === 'implemented' ? 'OWNED' : 'REPORTED'} :: ${rule.id} :: ${rule.status}${owners.length > 0 ? ` :: ${owners.join(', ')}` : ''}`);
}

const errors = [
  ...unknownManifestRules.map((ruleId) => `manifest references unknown matrix rule '${ruleId}'.`),
  ...implementedWithoutAudit.map((rule) => `implemented matrix rule '${rule.id}' has no executable audit owner.`),
  ...implementedTemporalMappingErrors,
  ...incompleteRuleMetadata.map((rule) => `matrix rule '${rule.id}' is missing required owner/query/severity/result/evidence metadata.`),
];

if (errors.length > 0) {
  console.error('\nCoverage check failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log('\nCoverage check passed: every implemented matrix rule has an executable audit owner; implemented Phase 03 temporal rows have complete fixture/step evidence metadata; partial, planned, and artifact-only rows remain reported as intentionally incomplete.');

function parseMatrixRules(markdown, matrixPath) {
  const rows = markdown.split('\n').filter((line) => /^\| `(?:core|sdlc|workflow)\./.test(line));
  return rows.map((row) => {
    const cells = row.split('|').slice(1, -1).map((cell) => cell.trim());
    const id = cells[0]?.match(/^`([^`]+)`$/)?.[1];
    if (!id) throw new Error(`Unable to parse audit-matrix row: ${row}`);
    const phase = matrixPath.match(/\/phases\/(\d{2})\//)?.[1] ?? 'unknown';
    if (phase === '02') return { id, phase, owner: cells[1], queryBasis: cells[2], severityTiming: cells[3], resultShape: 'finding envelope', evidence: 'Implemented', status: 'implemented' };
    if (cells.length !== 6) throw new Error(`Unable to parse audit-matrix row: ${row}`);
    return { id, phase, owner: cells[1], queryBasis: cells[2], severityTiming: cells[3], resultShape: cells[4], evidence: cells[5], status: statusOf(cells[5]) };
  });
}

function statusOf(evidence) {
  const declaration = evidence.trim().replace(/^(?:\*{1,2}|_{1,2}|`)+/, '');
  const declaredStatus = declaration.match(/^(implemented|partial executable|blocked|pending|artifact-only|planned)\b/i)?.[1]?.toLowerCase();
  if (declaredStatus === 'implemented') return 'implemented';
  if (declaredStatus === 'partial executable') return 'partial';
  if (declaredStatus === 'blocked' || declaredStatus === 'pending' || declaredStatus === 'planned') return 'planned';
  if (declaredStatus === 'artifact-only') return 'artifact-only';
  if (/^`?P\d+-\d+(?:`|,)/.test(evidence)) return 'planned';
  throw new Error(`Matrix evidence/status has no recognized status: ${evidence}`);
}

function temporalMappingErrors(rule, auditIds, audits) {
  if (auditIds.length !== 1) return [`implemented Phase 03 matrix rule '${rule.id}' must have exactly one executable audit owner.`];
  const audit = audits.find((entry) => entry.id === auditIds[0]);
  const evidence = audit?.temporalEvidence;
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) {
    return [`implemented Phase 03 matrix rule '${rule.id}' owner '${auditIds[0]}' is missing temporalEvidence.`];
  }
  const errors = [];
  if (!Array.isArray(audit?.invariantIds) || audit.invariantIds.length === 0 || !audit.invariantIds.every((id) => typeof id === 'string' && id.length > 0)) errors.push('invariantIds');
  if (typeof evidence.fixtureId !== 'string' || evidence.fixtureId.length === 0) errors.push('fixtureId');
  if (!nonEmptyStepIds(evidence.positiveStepIds)) errors.push('positiveStepIds');
  if (!nonEmptyStepIds(evidence.negativeRecoveryStepIds)) errors.push('negativeRecoveryStepIds');
  if (!nonEmptyStepIds(evidence.teardownStepIds)) errors.push('teardownStepIds');
  return errors.map((field) => `implemented Phase 03 matrix rule '${rule.id}' owner '${auditIds[0]}' is missing required temporalEvidence.${field}.`);
}

function nonEmptyStepIds(value) {
  return Array.isArray(value) && value.length > 0 && value.every((step) => typeof step === 'string' && /^[HBNCT]\d+[A-Za-z0-9-]*$/.test(step));
}

function parseArguments(args) {
  const matrixPaths = [];
  let manifestPath = join(root, 'scripts', 'test', 'audit-manifest.json');
  const onlyRuleIds = [];
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === '--matrix') {
      const value = args[++index];
      if (!value) throw new Error('--matrix requires a path.');
      matrixPaths.push(value);
    } else if (args[index] === '--manifest') {
      const value = args[++index];
      if (!value) throw new Error('--manifest requires a path.');
      manifestPath = value;
    } else if (args[index] === '--rule') {
      const value = args[++index];
      if (!value) throw new Error('--rule requires a matrix rule ID.');
      onlyRuleIds.push(value);
    } else {
      throw new Error(`Unknown argument '${args[index]}'.`);
    }
  }
  return { matrixPaths: matrixPaths.length > 0 ? matrixPaths : defaultMatrixPaths, manifestPath, onlyRuleIds };
}

function countBy(items, key) {
  return items.reduce((counts, item) => {
    const value = key(item);
    counts[value] = (counts[value] ?? 0) + 1;
    return counts;
  }, {});
}

function relative(path) {
  return path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;
}
