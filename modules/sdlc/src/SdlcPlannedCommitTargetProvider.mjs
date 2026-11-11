import { createHash } from 'node:crypto';

export const SDLC_PLANNED_COMMIT_TARGET_PROVIDER_ID = 'sdlc.planned-commit';

/** Maps an exact, core-resolved SDLC planned-commit record to the generic Workflow target DTO. */
export const sdlcPlannedCommitTargetProvider = Object.freeze({
  providerId: SDLC_PLANNED_COMMIT_TARGET_PROVIDER_ID,
  version: '1.0.0',
  async resolveTarget(record) {
    if (record.logicalType !== 'planned-commit' || !validExactRef(record.ref)) return null;
    const payload = record.payload;
    if (!isObject(payload) || payload.status === 'superseded' || !validExactRef(payload.parentWorkItem) || !exactCriteria(payload.acceptanceCriteria, 'requirement', 'criterionId') || !exactCriteria(payload.plannedTests, 'test', 'stepId') || !exactRefs(payload.predecessors) || !isObject(payload.rollbackBoundary) || typeof payload.rollbackBoundary.description !== 'string' || !payload.rollbackBoundary.description || !validExactRef(payload.repository) || typeof payload.branch !== 'string' || !payload.branch || !validExactRef(payload.baseSnapshot) || !validExactRef(payload.executionPolicy) || !validExactRef(payload.executionPackage) || !readinessInputs(payload.readinessInputs) || !['candidate-review-required', 'candidate-validation-required'].includes(payload.completionPolicy)) return null;
    if ([payload.parentWorkItem, payload.repository, payload.baseSnapshot, payload.executionPolicy, payload.executionPackage, ...payload.predecessors, ...payload.readinessInputs.decisions, ...payload.readinessInputs.clarifications, ...payload.readinessInputs.contexts].some((ref) => ref.namespace !== record.ref.namespace) || payload.acceptanceCriteria.some((entry) => entry.requirement.namespace !== record.ref.namespace) || payload.plannedTests.some((entry) => entry.test.namespace !== record.ref.namespace)) return null;
    return Object.freeze({
      providerId: SDLC_PLANNED_COMMIT_TARGET_PROVIDER_ID,
      providerVersion: '1.0.0',
      target: Object.freeze({ ...record.ref }),
      versionDigest: `sha256:${createHash('sha256').update(JSON.stringify({ ref: record.ref, payload })).digest('hex')}`,
      repositoryScope: Object.freeze({ repository: Object.freeze({ ...payload.repository }), branch: payload.branch }),
    });
  },
});

function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function validExactRef(value) { return isObject(value) && typeof value.namespace === 'string' && value.namespace.length > 0 && typeof value.logicalId === 'string' && value.logicalId.length > 0 && typeof value.recordId === 'string' && value.recordId.length > 0 && Number.isInteger(value.version) && value.version > 0; }
function exactRefs(value) { return Array.isArray(value) && value.every(validExactRef); }
function exactCriteria(value, ref, nestedId) { return Array.isArray(value) && value.length > 0 && value.every((entry) => isObject(entry) && validExactRef(entry[ref]) && typeof entry[nestedId] === 'string' && entry[nestedId].length > 0); }
function readinessInputs(value) { return isObject(value) && exactRefs(value.decisions) && exactRefs(value.clarifications) && exactRefs(value.contexts); }