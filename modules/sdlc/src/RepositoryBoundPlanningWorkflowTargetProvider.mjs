import { createHash } from 'node:crypto';

export const SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_ID = 'sdlc.repository-bound-planning';
export const SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_VERSION = '1.0.0';
const EXTENSION_KEY = SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_ID;

/**
 * Resolves one exact, repository-bound planning work item into the generic
 * Workflow target DTO. The extension is module-owned; registration and queue
 * state remain core-owned.
 */
export const sdlcRepositoryBoundPlanningWorkflowTargetProvider = Object.freeze({
  providerId: SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_ID,
  version: SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_VERSION,

  async resolveTarget(record) {
    if (!record || record.logicalType !== 'work-item' || !validRef(record.ref)) return null;
    const input = getRepositoryBoundPlanningExtension(record.payload);
    if (!validInput(input) || input.product.namespace !== record.ref.namespace
      || input.repository.namespace !== record.ref.namespace
      || [...input.requirements, ...(input.designSpecRefs ?? []), ...(input.obligationRefs ?? [])].some((ref) => ref.namespace !== record.ref.namespace)) return null;

    const source = { ref: record.ref, payload: record.payload };
    return Object.freeze({
      providerId: SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_ID,
      providerVersion: SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_VERSION,
      target: Object.freeze({ ...record.ref }),
      versionDigest: digest(source),
      repositoryScope: Object.freeze({
        repository: Object.freeze({ ...input.repository }),
        branch: input.branch,
      }),
      executionRequirement: Object.freeze({
        requirementVersion: input.executionRequirement.requirementVersion,
        requirementDigest: input.executionRequirement.requirementDigest,
        profileId: input.executionRequirement.profileId,
        profileDeclarationVersion: input.executionRequirement.profileDeclarationVersion,
        requiredCapabilityIds: Object.freeze([...input.executionRequirement.requiredCapabilityIds]),
        providerId: SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_ID,
        providerVersion: SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_VERSION,
      }),
    });
  },
});

export function getRepositoryBoundPlanningExtension(payload) {
  const value = payload?.extensions?.[EXTENSION_KEY];
  return isObject(value) ? value : null;
}

export function validInput(input) {
  return isObject(input)
    && validRef(input.product)
    && validRef(input.repository)
    && nonEmpty(input.branch)
    && Array.isArray(input.requirements)
    && input.requirements.length > 0
    && input.requirements.length <= 20
    && input.requirements.every(validRef)
    && validOptionalRefs(input.designSpecRefs, 10)
    && validOptionalRefs(input.obligationRefs, 20)
    && validReadinessReceipt(input.requirementsReady, input.product, input.requirements)
    && validCurrentInputFlags(input.currentInputs, input.product, input.requirements)
    && validExecutionRequirement(input.executionRequirement);
}

function validReadinessReceipt(receipt, product, requirements) {
  if (!isObject(receipt) || receipt.status !== 'ready' || receipt.gate !== 'requirements-ready'
    || receipt.authoritative !== false || receipt.persistent !== false || receipt.repoLess !== true
    || receipt.repositoryBinding !== false || receipt.workflowEligible !== false
    || receipt.executionAuthorized !== false || !digestPattern(receipt.inputDigest)
    || !isObject(receipt.citations) || !sameRef(receipt.citations.product, product)
    || !sameRefs(receipt.citations.requirements, requirements)
    || !Array.isArray(receipt.citations.planningIssues)
    || receipt.blockers?.length > 0) return false;
  return true;
}

function validCurrentInputFlags(flags, product, requirements) {
  return isObject(flags) && flags.product === true
    && Array.isArray(flags.requirements) && sameRefs(flags.requirements, requirements)
    && sameRef(flags.productRef, product);
}

function validExecutionRequirement(value) {
  return isObject(value)
    && nonEmpty(value.requirementVersion)
    && digestPattern(value.requirementDigest)
    && nonEmpty(value.profileId)
    && Number.isInteger(value.profileDeclarationVersion)
    && value.profileDeclarationVersion > 0
    && Array.isArray(value.requiredCapabilityIds)
    && value.requiredCapabilityIds.length > 0
    && value.requiredCapabilityIds.every(nonEmpty)
    && new Set(value.requiredCapabilityIds).size === value.requiredCapabilityIds.length;
}

function validRef(value) {
  return isObject(value) && nonEmpty(value.namespace) && nonEmpty(value.logicalId)
    && nonEmpty(value.recordId) && Number.isInteger(value.version) && value.version > 0;
}

function validOptionalRefs(value, max) { return value === undefined || (Array.isArray(value) && value.length <= max && value.every(validRef)); }

function sameRefs(left, right) {
  return Array.isArray(left) && Array.isArray(right) && left.length === right.length
    && left.every((value, index) => sameRef(value, right[index]));
}

function sameRef(left, right) {
  return validRef(left) && validRef(right)
    && left.namespace === right.namespace && left.logicalId === right.logicalId
    && left.recordId === right.recordId && left.version === right.version;
}

function digestPattern(value) { return typeof value === 'string' && /^sha256:[0-9a-f]{64}$/u.test(value); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function digest(value) { return `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`; }
function canonical(value) {
  if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`;
}