import { createHash } from 'node:crypto';

export const SDLC_CLARIFICATION_TARGET_PROVIDER_ID = 'sdlc.clarification-target';
export const SDLC_CLARIFICATION_TARGET_PROVIDER_VERSION = '1.0.0';

/** Resolves only an exact bounded clarification record into a generic Workflow target. */
export const sdlcClarificationWorkflowTargetProvider = Object.freeze({
  providerId: SDLC_CLARIFICATION_TARGET_PROVIDER_ID,
  version: SDLC_CLARIFICATION_TARGET_PROVIDER_VERSION,
  async resolveTarget(record) {
    if (!record || !validRef(record.ref)) return null;
    const input = record.payload?.extensions?.['sdlc.clarification-workflow'];
    if (!validInput(input) || input.intendedAnswerer.kind !== 'human') return null;
    const refs = [input.workItem, input.requirement, input.repository, input.attempt, input.wait, input.executionRequirement.profile];
    if (refs.some((ref) => ref.namespace !== record.ref.namespace)) return null;
    if (record.logicalType !== 'clarification-request' && (record.logicalType !== 'work-item' || input.phase !== 'pre-question')) return null;
    return Object.freeze({
      providerId: SDLC_CLARIFICATION_TARGET_PROVIDER_ID,
      providerVersion: SDLC_CLARIFICATION_TARGET_PROVIDER_VERSION,
      target: Object.freeze({ ...record.ref }),
      versionDigest: `sha256:${createHash('sha256').update(canonical({ ref: record.ref, payload: record.payload })).digest('hex')}`,
      repositoryScope: Object.freeze({ repository: Object.freeze({ ...input.repository }), branch: input.branch }),
      executionRequirement: Object.freeze({ ...input.executionRequirement, profileId: input.executionRequirement.profileId ?? input.executionRequirement.profile.logicalId, profileDeclarationVersion: input.executionRequirement.profileDeclarationVersion ?? input.executionRequirement.profile.version, providerId: SDLC_CLARIFICATION_TARGET_PROVIDER_ID, providerVersion: SDLC_CLARIFICATION_TARGET_PROVIDER_VERSION }),
    });
  },
});

export function getClarificationWorkflowExtension(payload) { const value = payload?.extensions?.['sdlc.clarification-workflow']; return isObject(value) ? value : null; }
export function validInput(input) { return isObject(input) && validRef(input.workItem) && validRef(input.requirement) && validRef(input.repository) && validRef(input.attempt) && validRef(input.wait) && nonEmpty(input.branch) && isObject(input.intendedAnswerer) && input.intendedAnswerer.kind === 'human' && nonEmpty(input.intendedAnswerer.id) && ['javascript', 'python'].includes(input.languagePolicy?.selected) && Array.isArray(input.languagePolicy.aliases) && input.languagePolicy.aliases.every(nonEmpty) && isObject(input.executionRequirement) && validRef(input.executionRequirement.profile) && nonEmpty(input.executionRequirement.roleId) && Array.isArray(input.executionRequirement.requiredCapabilityIds) && input.executionRequirement.requiredCapabilityIds.length > 0 && input.executionRequirement.requiredCapabilityIds.every(nonEmpty); }
function validRef(value) { return isObject(value) && nonEmpty(value.namespace) && nonEmpty(value.logicalId) && nonEmpty(value.recordId) && Number.isInteger(value.version) && value.version > 0; }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`; }
