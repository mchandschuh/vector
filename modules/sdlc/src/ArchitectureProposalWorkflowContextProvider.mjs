import { createHash } from 'node:crypto';
import { getRepositoryBoundPlanningExtension, validInput } from './RepositoryBoundPlanningWorkflowTargetProvider.mjs';
import { ARCHITECTURE_PROPOSER_PROVIDER_ID, ARCHITECTURE_PROPOSER_PROVIDER_VERSION } from './agent-work/architectureProposer.agentWork.mjs';

export const sdlcArchitectureProposalWorkflowContextProvider = Object.freeze({
  providerId: ARCHITECTURE_PROPOSER_PROVIDER_ID,
  version: ARCHITECTURE_PROPOSER_PROVIDER_VERSION,
  async compileContext(target, records) {
    const work = await records.getExact(target.target);
    const input = getRepositoryBoundPlanningExtension(work?.payload);
    const architecture = work?.payload?.extensions?.['sdlc.architecture-proposal'];
    if (!work || work.logicalType !== 'work-item' || !validInput(input) || !validArchitecture(architecture)) return result('unverifiable', target);
    const refs = [target.target, input.product, input.repository, ...input.requirements, ...input.requirementsReady.citations.planningIssues, ...architecture.driverRefs, ...architecture.requirementRefs, ...architecture.riskRefs];
    const unique = [...new Map(refs.map((ref) => [key(ref), ref])).values()].sort((left, right) => key(left).localeCompare(key(right)));
    const resolved = await Promise.all(unique.map((ref) => records.getExact(ref)));
    if (resolved.some((record) => !record)) return result('unverifiable', target);
    return Object.freeze({ status: 'compiled', target, packageRef: target.target, policyRef: input.product, inputRefs: Object.freeze(unique), inputDigest: digest({ target: target.target, unique }), selectionWatermark: `agent-work-journal:${target.target.namespace}:1`, compiler: Object.freeze({ id: 'sdlc-architecture-proposal-context', version: ARCHITECTURE_PROPOSER_PROVIDER_VERSION }), sections: Object.freeze([
      section('role', 10, true, 'Compare bounded architecture alternatives only; deterministic and human authority own selection, finalization, readiness, approval, and risk acceptance.', [target.target]),
      section('repository', 20, true, JSON.stringify({ repository: input.repository, branch: input.branch }), [input.repository]),
      section('architecture-drivers', 30, true, JSON.stringify(architecture.driverRefs), architecture.driverRefs),
      section('requirements', 40, true, JSON.stringify(architecture.requirementRefs), architecture.requirementRefs),
      section('risks', 50, true, JSON.stringify(architecture.riskRefs), architecture.riskRefs),
      section('provenance', 60, true, JSON.stringify({ sourceDigest: architecture.sourceDigest, referenceFormat: '{ namespace, logicalId, recordId, version }' }), architecture.driverRefs),
    ]), omissions: Object.freeze([]), inference: Object.freeze([]) });
  },
});

function validArchitecture(value) { return value && typeof value === 'object' && Array.isArray(value.driverRefs) && value.driverRefs.length > 0 && value.driverRefs.every(validRef) && Array.isArray(value.requirementRefs) && value.requirementRefs.every(validRef) && Array.isArray(value.riskRefs) && value.riskRefs.every(validRef) && (!value.sourceDigest || /^sha256:[0-9a-f]{64}$/u.test(value.sourceDigest)); }
function validRef(value) { return value && typeof value.namespace === 'string' && typeof value.logicalId === 'string' && typeof value.recordId === 'string' && Number.isInteger(value.version) && value.version > 0; }
function result(status, target) { return Object.freeze({ status, target, packageRef: target.target, policyRef: target.target, inputRefs: Object.freeze([]), inputDigest: digest({ status, target: target.target }), selectionWatermark: 'unavailable', compiler: Object.freeze({ id: 'sdlc-architecture-proposal-context', version: ARCHITECTURE_PROPOSER_PROVIDER_VERSION }), sections: Object.freeze([]), omissions: Object.freeze([{ sectionId: 'architecture-proposal-context', reasonCode: 'EXACT_INPUT_UNRESOLVABLE' }]), inference: Object.freeze([]) }); }
function section(sectionId, order, required, content, sourceRefs) { return Object.freeze({ sectionId, order, required, content, sourceRefs: Object.freeze(sourceRefs) }); }
function key(ref) { return `${ref.namespace}\u0000${ref.logicalId}\u0000${ref.recordId}\u0000${ref.version}`; }
function digest(value) { return `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`; }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([name, child]) => `${JSON.stringify(name)}:${canonical(child)}`).join(',')}}`; }