/**
 * SDLC repository-alias / proxy collision audit provider (P4-10 / P4-11).
 *
 * Read-only current-payload rule. Reports every unreviewed collision it
 * sees as one `ALIAS_COLLISION_DETECTED` finding, with the canonical
 * envelope shape used by the other SDLC audit providers. It NEVER emits
 * a finding for an alias whose `payload.reconciliationStatus` is
 * `confirmed-duplicate` or `confirmed-distinct`.
 *
 * The recovery pointer explicitly references the `sdlc alias merge`
 * command. Per P4-D6, no automatic silent merge or delete is permitted;
 * the audit provider only reports — it does not act.
 *
 * The rule ID `sdlc.collision.alias-candidate` is the stable Phase 04
 * audit-matrix row in `.docs/workflows/sdlc/phases/04/audit-matrix.md`;
 * it is mapped to the executable owner `audit.sdlc-phase-four` in
 * `scripts/test/audit-manifest.json`.
 */

import { detectAliasCollisions } from './RepositoryAliasDetection.mjs';

const RULE_ID = 'sdlc.collision.alias-candidate';

function finding(collision) {
  const aliasExactRef = `${collision.aliasRef.namespace}:${collision.aliasRef.logicalId}@current`;
  const canonicalExactRef = `${collision.canonicalCandidateRef.namespace}:${collision.canonicalCandidateRef.logicalId}@current`;
  return Object.freeze({
    ruleId: RULE_ID,
    owner: 'module:sdlc',
    severity: 'warning',
    code: 'ALIAS_COLLISION_DETECTED',
    reasonCode: 'ALIAS_COLLISION_DETECTED',
    message: `Repository alias ${collision.aliasRef.namespace}:${collision.aliasRef.logicalId} is a candidate duplicate of ${collision.canonicalCandidateRef.namespace}:${collision.canonicalCandidateRef.logicalId} (normalized identity key ${collision.provider} / ${collision.normalizedUrl}).`,
    affectedRefs: Object.freeze([aliasExactRef, canonicalExactRef]),
    exactRefs: Object.freeze([aliasExactRef, canonicalExactRef]),
    queryBasis: 'current repository-alias payload provider + aliasUrl identity match against component/external-dependency/repository records in the same namespace',
    proof: Object.freeze({ kind: 'current-payload-query', queryBasis: 'detection criterion: normalized (provider, aliasUrl) key equality across repository-alias and component/external-dependency/repository records' }),
    recovery: collision.recovery,
    details: Object.freeze({
      provider: collision.provider,
      normalizedUrl: collision.normalizedUrl,
      matchKind: collision.matchKind,
      queryBasis: 'current payload provider + aliasUrl identity match',
    }),
  });
}

/**
 * @typedef {{ id: string; audit: (input: { records: readonly unknown[] }) => readonly unknown[] }} AuditProvider
 */

/**
 * Module-owned audit provider. Sources the SDLC records directly via the
 * `records` argument supplied by the generic core audit orchestrator.
 *
 * @type {AuditProvider}
 */
export const repositoryAliasAuditProvider = Object.freeze({
  id: 'sdlc.repository-alias-audit',
  audit: ({ records }) => {
    if (!Array.isArray(records)) return Object.freeze([]);
    const findings = detectAliasCollisions(records);
    return Object.freeze(findings.map(finding));
  },
});

export const _internal = Object.freeze({ RULE_ID });