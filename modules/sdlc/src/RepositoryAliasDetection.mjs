/**
 * SDLC repository-alias / proxy collision detection (P4-10).
 *
 * Pure detection: given a list of current records (the four SDLC logical
 * types in scope: `component`, `external-dependency`, `repository`,
 * `repository-alias`), return a sorted list of collision findings
 * describing each `(alias, candidate)` pair that shares the normalized
 * `(provider, aliasUrl)` identity key.
 *
 * Detection is **pure** — never reads from storage, never writes, never
 * deletes. The caller (the `sdlc alias detect` command or the
 * `RepositoryAliasAuditProvider`) is responsible for sourcing the records
 * via the public `context.records.list` façade and for surfacing the
 * findings. P4-D6 mandates that detection reports a finding without
 * altering any data; this module exists to make that contract machine
 * checkable.
 */

const SDLC_TYPES = Object.freeze(['component', 'external-dependency', 'repository', 'repository-alias']);
const CANDIDATE_TYPES = Object.freeze(['component', 'external-dependency', 'repository']);

/**
 * Normalize an `aliasUrl` per the P4-10 detection criterion:
 *   - lowercases scheme + host (case-insensitive equality);
 *   - trims a single trailing `/` from the path;
 *   - leaves the rest of the path unchanged.
 *
 * Returns `null` when the value is not a non-empty string.
 */
function normalizeUrl(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const match = /^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)([^/]+)(\/.*)?$/u.exec(trimmed);
  if (!match) return null;
  const [, scheme, host, path] = match;
  const normalizedHost = host.toLowerCase();
  let normalizedPath = path ?? '';
  if (normalizedPath.endsWith('/') && normalizedPath.length > 1) normalizedPath = normalizedPath.slice(0, -1);
  return `${scheme.toLowerCase()}${normalizedHost}${normalizedPath}`;
}

/**
 * Normalize a provider string: trim + lowercase. Returns `null` when
 * the value is missing or empty.
 */
function normalizeProvider(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.toLowerCase();
}

/**
 * @typedef {object} NormalizedIdentity
 * @property {string} provider
 * @property {string} aliasUrl
 */

/**
 * @param {Record<string, unknown>} record
 * @returns {NormalizedIdentity | null}
 */
function identityOf(record) {
  if (!record || typeof record !== 'object') return null;
  const payload = (record.payload && typeof record.payload === 'object') ? record.payload : {};
  const provider = normalizeProvider(payload.provider);
  const aliasUrl = normalizeUrl(payload.aliasUrl);
  if (!provider || !aliasUrl) return null;
  return Object.freeze({ provider, aliasUrl });
}

/**
 * @typedef {object} AliasRecordRef
 * @property {string} namespace
 * @property {string} logicalId
 */

/**
 * @typedef {object} CollisionFinding
 * @property {AliasRecordRef} aliasRef
 * @property {AliasRecordRef} canonicalCandidateRef
 * @property {AliasRecordRef} matchedRef
 * @property {string} provider
 * @property {string} normalizedUrl
 * @property {'url-and-provider'} matchKind
 * @property {'ALIAS_COLLISION_DETECTED'} reasonCode
 * @property {string} recovery
 */

/**
 * Detect collisions deterministically. Returns a sorted, frozen array of
 * collision findings.
 *
 * @param {readonly unknown[]} records - current records (RecordOutput shape)
 * @returns {readonly CollisionFinding[]}
 */
export function detectAliasCollisions(records) {
  if (!Array.isArray(records)) return Object.freeze([]);
  const aliases = [];
  const candidates = [];
  for (const record of records) {
    if (!record || typeof record !== 'object') continue;
    const logicalType = record.logicalType;
    if (typeof logicalType !== 'string') continue;
    if (logicalType === 'repository-alias') {
      const payload = (record.payload && typeof record.payload === 'object') ? record.payload : {};
      if (payload.reconciliationStatus !== 'unreviewed') continue;
      const identity = identityOf(record);
      if (!identity) continue;
      aliases.push(Object.freeze({ record, identity, namespace: String(record.namespace ?? ''), logicalId: String(record.logicalId ?? '') }));
      continue;
    }
    if (CANDIDATE_TYPES.includes(logicalType)) {
      const identity = identityOf(record);
      if (!identity) continue;
      candidates.push(Object.freeze({ record, identity, namespace: String(record.namespace ?? ''), logicalId: String(record.logicalId ?? '') }));
    }
  }

  const findings = [];
  for (const alias of aliases) {
    const canonicalCandidate = (alias.record.payload && typeof alias.record.payload === 'object')
      ? alias.record.payload.canonicalCandidate
      : null;
    if (!canonicalCandidate || typeof canonicalCandidate !== 'object') continue;
    const canonicalNamespace = typeof canonicalCandidate.namespace === 'string' ? canonicalCandidate.namespace : '';
    const canonicalLogicalId = typeof canonicalCandidate.logicalId === 'string' ? canonicalCandidate.logicalId : '';
    if (!canonicalNamespace || !canonicalLogicalId) continue;
    const sameNamespaceCandidates = candidates.filter((candidate) => candidate.namespace === canonicalNamespace && candidate.logicalId === canonicalLogicalId && candidate.identity.provider === alias.identity.provider && candidate.identity.aliasUrl === alias.identity.aliasUrl);
    for (const candidate of sameNamespaceCandidates) {
      findings.push(Object.freeze({
        aliasRef: Object.freeze({ namespace: alias.namespace, logicalId: alias.logicalId }),
        canonicalCandidateRef: Object.freeze({ namespace: canonicalNamespace, logicalId: canonicalLogicalId }),
        matchedRef: Object.freeze({ namespace: candidate.namespace, logicalId: candidate.logicalId }),
        provider: alias.identity.provider,
        normalizedUrl: alias.identity.aliasUrl,
        matchKind: 'url-and-provider',
        reasonCode: 'ALIAS_COLLISION_DETECTED',
        recovery: 'Run `sdlc alias merge --alias <ns:logicalId> --into <ns:logicalId> --actor <id> --reason <text>` to advance reconciliation.',
      }));
    }
  }

  findings.sort((left, right) => {
    if (left.aliasRef.namespace !== right.aliasRef.namespace) return left.aliasRef.namespace.localeCompare(right.aliasRef.namespace);
    if (left.aliasRef.logicalId !== right.aliasRef.logicalId) return left.aliasRef.logicalId.localeCompare(right.aliasRef.logicalId);
    if (left.canonicalCandidateRef.namespace !== right.canonicalCandidateRef.namespace) return left.canonicalCandidateRef.namespace.localeCompare(right.canonicalCandidateRef.namespace);
    return left.canonicalCandidateRef.logicalId.localeCompare(right.canonicalCandidateRef.logicalId);
  });

  return Object.freeze(findings);
}

export const _internal = Object.freeze({ SDLC_TYPES, CANDIDATE_TYPES, normalizeUrl, normalizeProvider, identityOf });