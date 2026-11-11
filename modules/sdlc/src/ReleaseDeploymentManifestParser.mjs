/**
 * SDLC release/deployment manifest parser (P4-09).
 *
 * Pure parser: turns an arbitrary JSON value into a normalized
 * `NormalizedManifest` shape or throws `ReleaseManifestError` with one of
 * the four module reason codes
 * (`RELEASE_MANIFEST_INVALID`, `RELEASE_MANIFEST_REFERENCE_UNRESOLVED`,
 * `RELEASE_MANIFEST_PREDICATE_UNDEFINED`, `RELEASE_MANIFEST_IDENTITY_CONFLICT`).
 *
 * This module is pure (no I/O, no transaction, no clock, no imports from
 * `src/core/`). It is consumed by `ReleaseDeploymentManifestValidator.mjs`
 * and `ReleaseDeploymentIngestionCommands.mjs` and is unit-tested as a pure
 * function.
 */

import { createHash } from 'node:crypto';

const SECRET_LIKE = /(?:password|secret|token|api[_-]?key)\s*[=:]/iu;

const trim = (value) => (typeof value === 'string' ? value.trim() : '');
const nonEmptyString = (value) => typeof value === 'string' && value.trim().length > 0;
const safeText = (label, value) => {
  if (!nonEmptyString(value)) return value;
  if (SECRET_LIKE.test(value)) throw new ReleaseManifestError('RELEASE_MANIFEST_INVALID', `${label} must not contain secret-bearing arguments or values.`);
  return value;
};

export class ReleaseManifestError extends Error {
  constructor(reasonCode, message, details = {}) {
    super(message);
    this.name = 'ReleaseManifestError';
    this.code = reasonCode;
    this.reasonCode = reasonCode;
    Object.assign(this, details);
  }
}

function parseReleaseBlock(release, issues) {
  if (!release || typeof release !== 'object') { issues.push('release is required (object).'); return undefined; }
  const namespace = trim(release.namespace);
  const logicalId = trim(release.logicalId);
  if (!nonEmptyString(namespace)) issues.push('release.namespace is required (non-empty string).');
  if (!nonEmptyString(logicalId)) issues.push('release.logicalId is required (non-empty string).');
  const title = safeText('release.title', release.title);
  const summary = release.summary !== undefined ? safeText('release.summary', release.summary) : undefined;
  const payload = release.payload && typeof release.payload === 'object' ? release.payload : (issues.push('release.payload is required (object).'), {});
  const version = trim(payload.version);
  if (!nonEmptyString(version)) issues.push('release.payload.version is required (non-empty string).');
  const status = payload.status;
  if (status !== 'draft' && status !== 'published' && status !== 'withdrawn') issues.push(`release.payload.status must be one of draft|published|withdrawn (got ${JSON.stringify(status)}).`);
  const publishedAt = payload.publishedAt !== undefined ? trim(payload.publishedAt) : undefined;
  const extensions = payload.extensions !== undefined && typeof payload.extensions === 'object' ? Object.freeze({ ...payload.extensions }) : undefined;
  return Object.freeze({
    namespace, logicalId, title, summary,
    payload: Object.freeze({ version, status, publishedAt, extensions }),
  });
}

function parseList(value, label, itemParser) {
  if (value === undefined) return Object.freeze([]);
  if (!Array.isArray(value)) throw new ReleaseManifestError('RELEASE_MANIFEST_INVALID', `${label} must be an array.`);
  const issues = [];
  const out = [];
  for (let index = 0; index < value.length; index += 1) {
    try {
      out.push(itemParser(value[index], index, issues));
    } catch (error) {
      if (error instanceof ReleaseManifestError) throw error;
      throw new ReleaseManifestError('RELEASE_MANIFEST_INVALID', `${label}[${index}] invalid: ${error.message}`);
    }
  }
  if (issues.length > 0) throw new ReleaseManifestError('RELEASE_MANIFEST_INVALID', `${label} invalid: ${issues.join(' ')}`);
  return Object.freeze(out);
}

function parseContainsEntry(entry, index) {
  if (!entry || typeof entry !== 'object') throw new ReleaseManifestError('RELEASE_MANIFEST_REFERENCE_UNRESOLVED', `contains[${index}] must be an object.`);
  const predicate = trim(entry.predicate);
  if (predicate !== 'releaseContains') throw new ReleaseManifestError('RELEASE_MANIFEST_PREDICATE_UNDEFINED', `contains[${index}].predicate must be 'releaseContains' (got ${JSON.stringify(predicate)}).`);
  const target = entry.target;
  if (!target || typeof target !== 'object') throw new ReleaseManifestError('RELEASE_MANIFEST_REFERENCE_UNRESOLVED', `contains[${index}].target must be a qualified reference.`);
  const namespace = trim(target.namespace);
  const logicalId = trim(target.logicalId);
  if (!nonEmptyString(namespace) || !nonEmptyString(logicalId)) {
    throw new ReleaseManifestError('RELEASE_MANIFEST_REFERENCE_UNRESOLVED', `contains[${index}].target must be a qualified reference with namespace and logicalId.`);
  }
  return Object.freeze({ predicate, target: Object.freeze({ namespace, logicalId }) });
}

function parseDeploymentEntry(entry, index, issues) {
  if (!entry || typeof entry !== 'object') throw new ReleaseManifestError('RELEASE_MANIFEST_INVALID', `deployments[${index}] must be an object.`);
  const logicalId = trim(entry.logicalId);
  if (!nonEmptyString(logicalId)) issues.push(`deployments[${index}].logicalId is required (non-empty string).`);
  const payload = entry.payload && typeof entry.payload === 'object' ? entry.payload : (issues.push(`deployments[${index}].payload is required (object).`), {});
  const environment = trim(payload.environment);
  if (!nonEmptyString(environment)) issues.push(`deployments[${index}].payload.environment is required (non-empty string).`);
  const status = payload.status;
  if (!['planned', 'running', 'succeeded', 'failed', 'rolled-back', 'cancelled'].includes(status)) {
    issues.push(`deployments[${index}].payload.status must be one of planned|running|succeeded|failed|rolled-back|cancelled (got ${JSON.stringify(status)}).`);
  }
  const externalReferences = Array.isArray(payload.externalReferences) && payload.externalReferences.length >= 1 ? payload.externalReferences.map((ref, refIndex) => {
    if (!ref || typeof ref !== 'object') { issues.push(`deployments[${index}].payload.externalReferences[${refIndex}] must be an object.`); return Object.freeze({}); }
    const system = trim(ref.system); const externalId = trim(ref.externalId);
    if (!nonEmptyString(system)) issues.push(`deployments[${index}].payload.externalReferences[${refIndex}].system is required (non-empty string).`);
    if (!nonEmptyString(externalId)) issues.push(`deployments[${index}].payload.externalReferences[${refIndex}].externalId is required (non-empty string).`);
    return Object.freeze({ system, externalId });
  }) : (issues.push(`deployments[${index}].payload.externalReferences is required (array of {system, externalId}, min 1).`), []);
  const deployedAt = payload.deployedAt !== undefined ? trim(payload.deployedAt) : undefined;
  const deployedRelease = entry.deployedRelease;
  if (!deployedRelease || typeof deployedRelease !== 'object') { issues.push(`deployments[${index}].deployedRelease is required (qualified reference).`); return undefined; }
  const drNs = trim(deployedRelease.namespace);
  const drLid = trim(deployedRelease.logicalId);
  if (!nonEmptyString(drNs) || !nonEmptyString(drLid)) {
    throw new ReleaseManifestError('RELEASE_MANIFEST_REFERENCE_UNRESOLVED', `deployments[${index}].deployedRelease must be a qualified reference with namespace and logicalId.`);
  }
  return Object.freeze({
    logicalId,
    payload: Object.freeze({ environment, status, externalReferences, deployedAt }),
    deployedRelease: Object.freeze({ namespace: drNs, logicalId: drLid }),
  });
}

function parseBuiltAsEntry(entry, index) {
  if (!entry || typeof entry !== 'object') throw new ReleaseManifestError('RELEASE_MANIFEST_REFERENCE_UNRESOLVED', `builtAs[${index}] must be an object.`);
  const source = entry.source;
  const target = entry.target;
  if (!source || typeof source !== 'object' || !nonEmptyString(trim(source.namespace)) || !nonEmptyString(trim(source.logicalId))) {
    throw new ReleaseManifestError('RELEASE_MANIFEST_REFERENCE_UNRESOLVED', `builtAs[${index}].source must be a qualified reference.`);
  }
  if (!target || typeof target !== 'object' || !nonEmptyString(trim(target.namespace)) || !nonEmptyString(trim(target.logicalId))) {
    throw new ReleaseManifestError('RELEASE_MANIFEST_REFERENCE_UNRESOLVED', `builtAs[${index}].target must be a qualified reference.`);
  }
  return Object.freeze({
    source: Object.freeze({ namespace: trim(source.namespace), logicalId: trim(source.logicalId) }),
    target: Object.freeze({ namespace: trim(target.namespace), logicalId: trim(target.logicalId) }),
  });
}

export function parseReleaseDeploymentManifest(input) {
  let raw = input;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch (error) {
      throw new ReleaseManifestError('RELEASE_MANIFEST_INVALID', `Manifest JSON is not parseable: ${error.message}`);
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ReleaseManifestError('RELEASE_MANIFEST_INVALID', 'Manifest envelope must be a JSON object.');
  }
  const envelope = raw;
  const issues = [];
  const manifestId = trim(envelope.manifestId);
  if (!nonEmptyString(manifestId)) issues.push('manifestId is required (non-empty string).');
  const capturedAt = trim(envelope.capturedAt);
  if (!nonEmptyString(capturedAt)) issues.push('capturedAt is required (non-empty ISO-8601 string).');
  const sourceAuthority = envelope.sourceAuthority;
  if (!sourceAuthority || typeof sourceAuthority !== 'object') {
    issues.push('sourceAuthority is required (object with system and externalId).');
  } else {
    if (!nonEmptyString(sourceAuthority.system)) issues.push('sourceAuthority.system is required (non-empty string).');
    if (!nonEmptyString(sourceAuthority.externalId)) issues.push('sourceAuthority.externalId is required (non-empty string).');
  }
  const actorKind = envelope.actorKind;
  const actorId = trim(envelope.actorId);
  if (actorKind !== 'human' && actorKind !== 'agent' && actorKind !== 'service') issues.push('actorKind must be one of human|agent|service.');
  if (!nonEmptyString(actorId)) issues.push('actorId is required (non-empty string).');
  const release = parseReleaseBlock(envelope.release, issues);
  const contains = parseList(envelope.contains, 'contains', parseContainsEntry);
  const deployments = parseList(envelope.deployments, 'deployments', (entry, index, listIssues) => parseDeploymentEntry(entry, index, listIssues));
  const builtAs = parseList(envelope.builtAs, 'builtAs', parseBuiltAsEntry);
  if (issues.length > 0) throw new ReleaseManifestError('RELEASE_MANIFEST_INVALID', `Manifest envelope is invalid: ${issues.join(' ')}`);

  // Duplicate logicalId detection across the entire manifest.
  const seen = new Set();
  const dup = (key) => {
    if (seen.has(key)) throw new ReleaseManifestError('RELEASE_MANIFEST_INVALID', `Duplicate logicalId across the manifest: ${key}.`);
    seen.add(key);
  };
  dup(release.logicalId);
  for (const d of deployments) dup(d.logicalId);

  return Object.freeze({
    ok: true,
    value: Object.freeze({
      manifestId, capturedAt,
      sourceAuthority: Object.freeze({ system: trim(sourceAuthority.system), externalId: trim(sourceAuthority.externalId) }),
      actorKind, actorId,
      release,
      contains,
      deployments,
      builtAs,
    }),
  });
}

export function canonicalManifestDigest(manifest) {
  return createHash('sha256').update(canonicalJson(manifest)).digest('hex');
}

function canonicalJson(value) {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new ReleaseManifestError('RELEASE_MANIFEST_INVALID', 'Manifest must contain finite JSON numbers only.');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    // Sort arrays by their canonical-JSON representation so reordered input
    // yields the same digest (matches the plan-builder's `operations.sort`
    // ordering).
    const items = value.map(canonicalJson).sort();
    return `[${items.join(',')}]`;
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value).filter(([, item]) => item !== undefined).sort(([left], [right]) => left.localeCompare(right));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`;
  }
  throw new ReleaseManifestError('RELEASE_MANIFEST_INVALID', 'Manifest must contain JSON-compatible values only.');
}
