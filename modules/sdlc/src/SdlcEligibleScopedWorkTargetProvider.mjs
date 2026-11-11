import { createHash } from 'node:crypto';

export const SDLC_ELIGIBLE_SCOPED_WORK_PROVIDER_ID = 'sdlc.eligible-scoped-work';
export const SDLC_ELIGIBLE_SCOPED_WORK_PROVIDER_VERSION = '1.0.0';

const EXTENSION_KEY = 'sdlc.eligible-scoped-work';

/** Maps an exact SDLC work-item version with a complete U1 scope to a generic Workflow target. */
export const sdlcEligibleScopedWorkTargetProvider = Object.freeze({
  providerId: SDLC_ELIGIBLE_SCOPED_WORK_PROVIDER_ID,
  version: SDLC_ELIGIBLE_SCOPED_WORK_PROVIDER_VERSION,
  async resolveTarget(record) {
    if (record.logicalType !== 'work-item' || !validExactRef(record.ref)) return null;
    const input = getEligibilityExtension(record.payload);
    if (!input || !validOwner(input.owner) || !validScope(input.scope)
      || !validGates(input.gates) || !validExactRef(input.policy)) return null;
    if (input.executionRequirement !== undefined && !validExecutionRequirement(input.executionRequirement)) return null;

    const refs = [input.scope.repository, input.policy, ...input.gates.flatMap((gate) => gate.refs)];
    if (refs.some((ref) => ref.namespace !== record.ref.namespace)) return null;

    return Object.freeze({
      providerId: SDLC_ELIGIBLE_SCOPED_WORK_PROVIDER_ID,
      providerVersion: SDLC_ELIGIBLE_SCOPED_WORK_PROVIDER_VERSION,
      target: Object.freeze({ ...record.ref }),
      versionDigest: `sha256:${createHash('sha256').update(canonical({
        ref: record.ref,
        payload: record.payload,
      })).digest('hex')}`,
      repositoryScope: Object.freeze({
        repository: Object.freeze({ ...input.scope.repository }),
        branch: input.scope.branch,
      }),
      ...(input.executionRequirement ? { executionRequirement: Object.freeze({ ...input.executionRequirement, providerId: SDLC_ELIGIBLE_SCOPED_WORK_PROVIDER_ID, providerVersion: SDLC_ELIGIBLE_SCOPED_WORK_PROVIDER_VERSION }) } : {}),
    });
  },
});

export function getEligibilityExtension(payload) {
  const extension = payload?.extensions?.[EXTENSION_KEY];
  return isObject(extension) ? extension : null;
}

function validGates(value) {
  return Array.isArray(value) && value.length > 0 && value.every((gate) => isObject(gate)
    && nonEmpty(gate.id) && Array.isArray(gate.refs) && gate.refs.length > 0
    && gate.refs.every(validExactRef));
}

function validOwner(value) {
  return isObject(value) && ['human', 'team', 'service'].includes(value.kind)
    && nonEmpty(value.id);
}

function validScope(value) {
  return isObject(value) && validExactRef(value.repository) && nonEmpty(value.branch);
}

function validExecutionRequirement(value) {
  return isObject(value)
    && nonEmpty(value.requirementVersion)
    && /^sha256:[0-9a-f]{64}$/.test(value.requirementDigest)
    && nonEmpty(value.profileId)
    && Number.isInteger(value.profileDeclarationVersion)
    && value.profileDeclarationVersion > 0
    && Array.isArray(value.requiredCapabilityIds)
    && value.requiredCapabilityIds.length > 0
    && value.requiredCapabilityIds.every(nonEmpty);
}

function validExactRef(value) {
  return isObject(value) && nonEmpty(value.namespace) && nonEmpty(value.logicalId)
    && nonEmpty(value.recordId) && Number.isInteger(value.version) && value.version > 0;
}

function nonEmpty(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function canonical(value) {
  if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  return `{${Object.entries(value)
    .filter(([, item]) => item !== undefined)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, item]) => `${JSON.stringify(name)}:${canonical(item)}`).join(',')}}`;
}
