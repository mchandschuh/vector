import { createHash } from 'node:crypto';
import {
  getRepositoryBoundPlanningExtension,
  SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_ID,
  SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_VERSION,
  validInput,
} from './RepositoryBoundPlanningWorkflowTargetProvider.mjs';

const dependencies = new Map();

/**
 * Revalidates the exact product-level readiness projection and repository
 * binding before generic Workflow reconciliation can queue a target.
 */
export const sdlcRepositoryBoundPlanningWorkflowReadinessProvider = Object.freeze({
  providerId: SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_ID,
  version: SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_VERSION,

  async evaluateReadiness(target, records) {
    const work = await records.getExact(target.target);
    const input = getRepositoryBoundPlanningExtension(work?.payload);
    if (!work || work.logicalType !== 'work-item' || !validInput(input)) {
      return decision(target, 'unverifiable', [target.target], [{ code: 'REPOSITORY_BOUND_PLANNING_INPUT_INVALID', refs: [target.target] }]);
    }

    const designSpecRefs = input.designSpecRefs ?? [];
    const obligationRefs = input.obligationRefs ?? [];
    const refs = uniqueRefs([target.target, input.product, input.repository, ...input.requirements, ...input.requirementsReady.citations.planningIssues, ...designSpecRefs, ...obligationRefs]);
    const resolved = await Promise.all(refs.map((ref) => records.getExact(ref)));
    const missing = refs.filter((_, index) => !resolved[index]);
    if (missing.length > 0) return decision(target, 'unverifiable', refs, [{ code: 'EXACT_INPUT_UNRESOLVABLE', refs: missing }]);

    const byRef = new Map(resolved.map((record) => [key(record.ref), record]));
    const product = byRef.get(key(input.product));
    const repository = byRef.get(key(input.repository));
    const requirements = input.requirements.map((ref) => byRef.get(key(ref)));
    const issues = input.requirementsReady.citations.planningIssues.map((ref) => byRef.get(key(ref)));
    const designSpecs = designSpecRefs.map((ref) => byRef.get(key(ref)));
    const obligations = obligationRefs.map((ref) => byRef.get(key(ref)));
    const reasons = [];

    if (!product || product.logicalType !== 'product') reasons.push({ code: 'PRODUCT_INPUT_INVALID', refs: [input.product] });
    if (!repository || repository.logicalType !== 'repository') reasons.push({ code: 'REPOSITORY_INPUT_INVALID', refs: [input.repository] });
    if (requirements.some((record) => !record || record.logicalType !== 'requirement')) reasons.push({ code: 'REQUIREMENT_INPUT_INVALID', refs: input.requirements });
    if (issues.some((record) => !record)) reasons.push({ code: 'READINESS_ISSUE_INPUT_UNRESOLVABLE', refs: input.requirementsReady.citations.planningIssues });
    if (designSpecs.some((record) => !record || record.logicalType !== 'design-spec')) reasons.push({ code: 'DESIGN_SPEC_INPUT_INVALID', refs: designSpecRefs });
    if (obligations.some((record) => !record || record.logicalType !== 'planning-issue')) reasons.push({ code: 'OBLIGATION_INPUT_INVALID', refs: obligationRefs });

    const disposition = product?.payload?.productBoundary?.repositoryDisposition;
    if (!isBoundDisposition(disposition, input.repository, input.branch)) reasons.push({ code: 'REPOSITORY_BINDING_MISMATCH', refs: [input.product, input.repository] });
    if (requirements.some((record) => record?.payload?.status !== 'approved' || !Array.isArray(record.payload.acceptanceCriteria) || record.payload.acceptanceCriteria.length === 0)) {
      reasons.push({ code: 'REQUIREMENT_NOT_FINALIZED', refs: input.requirements });
    }
    if (input.currentInputs.product !== true || input.currentInputs.requirements.some((ref) => !sameRef(ref, input.requirements[indexOfRef(input.requirements, ref)]))) {
      reasons.push({ code: 'EXACT_INPUT_STALE', refs: [input.product, ...input.requirements] });
    }

    dependencies.set(key(target.target), refs);
    if (reasons.length > 0) return decision(target, 'blocked', refs, orderReasons(reasons));
    return decision(target, 'auto-dispatch', refs, [], { priority: 0, tieBreaker: targetKey(target.target) });
  },

  async findDirtyTargets(notification) {
    const changed = new Set(notification.changedRefs.map(key));
    return [...dependencies.entries()]
      .filter(([, refs]) => refs.some((ref) => changed.has(key(ref))))
      .map(([target]) => parseKey(target));
  },
});

function decision(target, outcome, refs, reasons, schedulingHint) {
  const ordered = orderReasons(reasons);
  return Object.freeze({
    target,
    outcome,
    inputDigest: digest({ target: target.target, refs, reasons: ordered }),
    policy: Object.freeze({ id: 'sdlc.repository-bound-planning', version: '1.0.0' }),
    evaluator: Object.freeze({ id: SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_ID, version: SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_VERSION }),
    reasons: Object.freeze(ordered.map((reason) => Object.freeze({ code: reason.code, refs: Object.freeze(reason.refs) }))),
    executionRequirement: target.executionRequirement,
    ...(schedulingHint ? { schedulingHint: Object.freeze(schedulingHint) } : {}),
  });
}

function isBoundDisposition(value, repository, branch) {
  return value?.state === 'bound' && sameRef(value.repository, repository) && value.branch === branch;
}
function orderReasons(reasons) { return [...reasons].sort((left, right) => `${left.code}:${left.refs.map(key).sort().join('|')}`.localeCompare(`${right.code}:${right.refs.map(key).sort().join('|')}`)); }
function uniqueRefs(refs) { return [...new Map(refs.map((ref) => [key(ref), ref])).values()].sort((left, right) => key(left).localeCompare(key(right))); }
function sameRef(left, right) { return Boolean(left && right && key(left) === key(right)); }
function key(ref) { return `${ref.namespace}\u0000${ref.logicalId}\u0000${ref.recordId}\u0000${ref.version}`; }
function parseKey(value) { const [namespace, logicalId, recordId, version] = value.split('\u0000'); return Object.freeze({ namespace, logicalId, recordId, version: Number(version) }); }
function indexOfRef(refs, value) { return refs.findIndex((ref) => sameRef(ref, value)); }
function targetKey(ref) { return `${ref.namespace}:${ref.logicalId}:${ref.recordId}:${ref.version}`; }
function digest(value) { return `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`; }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([keyName, child]) => `${JSON.stringify(keyName)}:${canonical(child)}`).join(',')}}`; }