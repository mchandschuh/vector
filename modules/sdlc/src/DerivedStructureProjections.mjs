import { reportEvidenceState } from './EvidenceStateReport.mjs';

const IMPACT_INDEX_KIND = 'sdlc.impact-index.v1';
const TRACEABILITY_MATRIX_KIND = 'sdlc.traceability-matrix.v1';
const ALGORITHM_VERSION = 'sdlc-derived-structures-v1';

/**
 * Cache an already-authorized live Phase 04 impact result without re-querying or
 * re-authorizing it. The source result remains authoritative; this is navigation-only.
 */
export function refreshImpactIndex({ context, result }) {
  const cache = requireCache(context);
  if (!result?.anchor?.namespace || !result?.anchor?.logicalId) throw new Error('impact index requires an authoritative impact result with an anchor');
  const sourceIds = [
    qualifiedRef(result.anchor),
    ...(result.dependents ?? []).map((item) => qualifiedRef(item.ref)),
    ...(result.denied ?? []).map((item) => qualifiedRef(item.ref)),
    ...(result.unavailable ?? []).map((item) => qualifiedRef(item.ref)),
    ...(result.paths ?? []).flatMap((path) => path.steps?.map((step) => step.relationshipId).filter(Boolean) ?? []),
  ];
  return cache.refresh({
    namespace: result.anchor.namespace,
    kind: IMPACT_INDEX_KIND,
    key: result.anchor.logicalId,
    content: result,
    sourceIds,
    algorithmVersion: ALGORITHM_VERSION,
    refreshedAt: context.clock.now(),
  });
}

/**
 * Cache a transparent requirement-to-evidence navigation matrix. It preserves the
 * existing evidence-state report and never turns an observation into a proof claim.
 */
export function refreshTraceabilityMatrix({ context, requirementRef, observations, applicability }) {
  const cache = requireCache(context);
  if (!requirementRef?.namespace || !requirementRef?.logicalId) throw new Error('traceability matrix requires a qualified requirement reference');
  const report = reportEvidenceState({ observations, applicability });
  const sourceIds = [
    qualifiedRef(requirementRef),
    ...report.observations.flatMap((observation) => [
      ...(observation.assertionId ? [observation.assertionId] : []),
      ...observation.exactRefs,
    ]),
  ];
  return cache.refresh({
    namespace: requirementRef.namespace,
    kind: TRACEABILITY_MATRIX_KIND,
    key: requirementRef.logicalId,
    content: {
      requirement: { namespace: requirementRef.namespace, logicalId: requirementRef.logicalId },
      observations: report.observations,
      groups: report.groups,
      conflicts: report.conflicts,
      missing: report.missing,
      applicability: report.applicability,
      adjudicated: false,
    },
    sourceIds,
    algorithmVersion: ALGORITHM_VERSION,
    refreshedAt: context.clock.now(),
  });
}

function requireCache(context) {
  if (!context?.derivedStructures || typeof context.derivedStructures.refresh !== 'function') throw new Error('SDLC derived projections require VdbCommandContext.derivedStructures');
  if (!context.clock || typeof context.clock.now !== 'function') throw new Error('SDLC derived projections require VdbCommandContext.clock');
  return context.derivedStructures;
}

function qualifiedRef(ref) {
  return `${ref.namespace}/${ref.logicalId}`;
}

export { ALGORITHM_VERSION, IMPACT_INDEX_KIND, TRACEABILITY_MATRIX_KIND };