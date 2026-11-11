import { createHash } from 'node:crypto';

export const SDLC_SUCCESSOR_PACKAGE_PROVIDER_ID = 'sdlc.human-answer-successor';

/**
 * Materializes the immutable SDLC records selected by a human clarification answer.
 * This service only uses the generic record and Workflow target façades; it cannot
 * write a queue row, claim, lease, or session.
 */
export class SuccessorPackageService {
  constructor(records, workflowTargets = undefined, clock = () => new Date()) {
    this.records = records;
    this.workflowTargets = workflowTargets;
    this.clock = clock;
  }

  async materialize(input) {
    validateMaterialization(input);
    const digest = answerDigest(input);
    const ids = successorIds(digest);
    const existing = await this.findExisting(input.namespace, ids, digest);
    if (existing) return Object.freeze({ status: 'unchanged', ...existing });
    const eligibility = successorEligibility(input);

    const workPayload = {
      ...clone(input.predecessorWorkPayload ?? {}),
      kind: input.predecessorWorkPayload?.kind ?? 'task',
      status: 'open',
      extensions: {
        ...clone(input.predecessorWorkPayload?.extensions ?? {}),
        'sdlc.human-answer-successor': {
          predecessorClarification: clone(input.clarificationRef),
          predecessorTarget: clone(input.targetRef),
          predecessorWorkItem: clone(input.predecessorRefs.workItem),
          predecessorRequirement: clone(input.predecessorRefs.requirement),
          predecessorTests: clone(input.predecessorRefs.tests),
          languagePolicy: clone(input.languagePolicy),
          selectedLanguage: input.selectedLanguage,
          answerDigest: digest,
          sourceIdempotencyKey: input.sourceIdempotencyKey,
          executionRequirement: clone(input.executionRequirement),
        },
        ...(eligibility ? { 'sdlc.eligible-scoped-work': eligibility } : {}),
      },
    };
    const work = await this.records.create({
      namespace: input.namespace,
      logicalType: 'work-item',
      recordKind: 'internal',
      logicalId: ids.workItem,
      title: `Human-answer successor: ${input.selectedLanguage}`,
      payload: workPayload,
    });
    const workRef = refFromResult(work, input.namespace, ids.workItem);

    const packageRef = plannedRef(input.namespace, ids.executionPackage);
    const plannedCommitRef = plannedRef(input.namespace, ids.plannedCommit);
    const packageRecord = await this.records.create({
      namespace: input.namespace,
      logicalType: 'execution-package',
      recordKind: 'internal',
      logicalId: ids.executionPackage,
      title: `Selected ${input.selectedLanguage} execution package`,
      metadata: { sdlcHumanAnswer: { answerDigest: digest, sourceIdempotencyKey: input.sourceIdempotencyKey } },
      payload: {
        plannedCommit: plannedCommitRef,
        designBrief: clone(input.successorInputs.designBrief),
        policy: clone(input.successorInputs.policy),
        inputDigest: digest,
        instructions: input.successorInputs.instructions,
        validationCheckpoints: input.predecessorRefs.tests.map(clone),
        stopContract: input.successorInputs.stopContract,
        inferenceProvenance: [],
      },
    });
    const actualPackageRef = refFromResult(packageRecord, input.namespace, ids.executionPackage, packageRef);

    const plannedRecord = await this.records.create({
      namespace: input.namespace,
      logicalType: 'planned-commit',
      recordKind: 'internal',
      logicalId: ids.plannedCommit,
      title: `Implement ${input.selectedLanguage} successor`,
      metadata: { sdlcHumanAnswer: { answerDigest: digest, sourceIdempotencyKey: input.sourceIdempotencyKey } },
      payload: {
        status: 'planned',
        parentWorkItem: workRef,
        acceptanceCriteria: [{ requirement: clone(input.predecessorRefs.requirement), criterionId: input.successorInputs.criterionId }],
        plannedTests: input.predecessorRefs.tests.map((test, index) => ({ test: clone(test), stepId: input.successorInputs.stepIds[index] ?? `STEP-${index + 1}` })),
        changeBoundary: clone(input.successorInputs.changeBoundary),
        predecessors: input.successorRefs?.plannedCommit ? [clone(input.successorRefs.plannedCommit)] : [],
        rollbackBoundary: clone(input.successorInputs.rollbackBoundary),
        repository: clone(input.successorInputs.repository),
        branch: input.successorInputs.branch,
        baseSnapshot: clone(input.successorInputs.baseSnapshot),
        executionPolicy: clone(input.predecessorRefs.policy ?? input.successorInputs.policy),
        executionPackage: actualPackageRef,
        readinessInputs: {
          decisions: [],
          clarifications: [clone(input.clarificationRef)],
          contexts: (input.successorInputs.contexts ?? []).map(clone),
        },
        completionPolicy: input.successorInputs.completionPolicy,
        updatePolicy: {
          successorOn: ['requirement', 'clarification', 'language-policy'],
          staleOn: ['base-snapshot'],
          reapprovalOn: ['execution-policy'],
        },
      },
    });
    // Both records deliberately use their first immutable version in the closed
    // mapping. Updating either side would create a circular version mismatch:
    // the package must cite the exact plan and the plan must cite that package.
    const targetRef = refFromResult(plannedRecord, input.namespace, ids.plannedCommit, plannedCommitRef);
    let registration;
    if (this.workflowTargets) {
      registration = await this.workflowTargets.register({
        providerId: 'sdlc.planned-commit',
        target: targetRef,
        sourceIdempotencyKey: `${input.sourceIdempotencyKey}:target`,
      });
    }
    return Object.freeze({ status: 'created', workItemRef: workRef, packageRef: actualPackageRef, targetRef, ...(registration ? { registration } : {}), answerDigest: digest });
  }

  async findExisting(namespace, ids, digest) {
    const values = await Promise.all([this.current(ids.workItem, namespace), this.current(ids.executionPackage, namespace), this.current(ids.plannedCommit, namespace)]);
    if (values.every((value) => value && (value.payload?.extensions?.['sdlc.human-answer-successor']?.answerDigest ?? value.metadata?.sdlcHumanAnswer?.answerDigest) === digest)) {
      return { workItemRef: recordRef(values[0]), packageRef: recordRef(values[1]), targetRef: recordRef(values[2]), answerDigest: digest };
    }
    if (values.some(Boolean)) throw error('SDLC_SUCCESSOR_IDEMPOTENCY_CONFLICT');
    return null;
  }

  async current(logicalId, namespace) {
    try { return await this.records.get(logicalId, namespace); } catch (cause) { if (cause?.code === 'NOT_FOUND') return null; throw cause; }
  }
}

function validateMaterialization(input) {
  if (!isObject(input) || !nonEmpty(input.namespace) || !nonEmpty(input.sourceIdempotencyKey) || !nonEmpty(input.selectedLanguage) || !validRef(input.clarificationRef) || !validRef(input.predecessorRefs?.workItem) || !validRef(input.predecessorRefs?.requirement) || !Array.isArray(input.predecessorRefs?.tests) || input.predecessorRefs.tests.length === 0 || !input.predecessorRefs.tests.every(validRef) || !isObject(input.languagePolicy) || !isObject(input.successorInputs)) throw error('SDLC_SUCCESSOR_INPUT_INVALID');
  if (input.executionRequirement !== undefined && !validExecutionRequirement(input.executionRequirement)) throw error('SDLC_SUCCESSOR_EXECUTION_REQUIREMENT_INVALID');
  const refs = [input.clarificationRef, input.predecessorRefs.workItem, input.predecessorRefs.requirement, ...input.predecessorRefs.tests, input.successorInputs.repository, input.successorInputs.policy, input.successorInputs.designBrief, input.successorInputs.baseSnapshot, ...(input.successorInputs.contexts ?? [])];
  if (refs.some((value) => !validRef(value) || value.namespace !== input.namespace)) throw error('SDLC_SUCCESSOR_SCOPE_INVALID');
  if (!nonEmpty(input.successorInputs.branch) || !nonEmpty(input.successorInputs.criterionId) || !/^AC-[A-Za-z0-9][A-Za-z0-9._-]*$/.test(input.successorInputs.criterionId) || !Array.isArray(input.successorInputs.instructions) || input.successorInputs.instructions.length === 0 || !input.successorInputs.instructions.every(nonEmpty) || !nonEmpty(input.successorInputs.stopContract) || !isObject(input.successorInputs.changeBoundary) || !isObject(input.successorInputs.rollbackBoundary) || !['candidate-review-required', 'candidate-validation-required'].includes(input.successorInputs.completionPolicy)) throw error('SDLC_SUCCESSOR_PACKAGE_INPUT_INVALID');
}
function successorEligibility(input) {
  const eligibility = clone(input.successorInputs.eligibility);
  if (!eligibility || input.executionRequirement === undefined) return eligibility;
  if (eligibility.executionRequirement !== undefined && canonical(eligibility.executionRequirement) !== canonical(input.executionRequirement)) throw error('SDLC_SUCCESSOR_EXECUTION_REQUIREMENT_CONFLICT');
  return { ...eligibility, executionRequirement: clone(input.executionRequirement) };
}
function validExecutionRequirement(value) { return isObject(value) && nonEmpty(value.requirementVersion) && /^sha256:[0-9a-f]{64}$/.test(value.requirementDigest) && nonEmpty(value.profileId) && Number.isInteger(value.profileDeclarationVersion) && value.profileDeclarationVersion > 0 && Array.isArray(value.requiredCapabilityIds) && value.requiredCapabilityIds.length > 0 && value.requiredCapabilityIds.every(nonEmpty); }

function answerDigest(input) { return `sha256:${createHash('sha256').update(canonical({ clarificationRef: input.clarificationRef, targetRef: input.targetRef, questionId: input.questionId, selectedLanguage: input.selectedLanguage, languagePolicy: input.languagePolicy, answer: input.answer, sourceIdempotencyKey: input.sourceIdempotencyKey })).digest('hex')}`; }
function successorIds(digest) { const suffix = digest.slice(7, 39); return { workItem: `p8_successor_work_${suffix}`, executionPackage: `p8_successor_package_${suffix}`, plannedCommit: `p8_successor_plan_${suffix}` }; }
function plannedRef(namespace, logicalId) { return { namespace, logicalId, recordId: `${logicalId}-v1`, version: 1 }; }
function refFromResult(result, namespace, logicalId, fallback = undefined) { return { namespace, logicalId, recordId: result?.recordId ?? fallback?.recordId ?? `${logicalId}-v1`, version: result?.version ?? fallback?.version ?? 1 }; }
function recordRef(record) { return { namespace: record.namespace, logicalId: record.logicalId, recordId: record.recordId ?? record.currentRecordId, version: record.version ?? record.currentVersion }; }
function validRef(value) { return isObject(value) && nonEmpty(value.namespace) && nonEmpty(value.logicalId) && nonEmpty(value.recordId) && Number.isInteger(value.version) && value.version > 0; }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function clone(value) { return value === undefined ? undefined : structuredClone(value); }
function error(code) { const value = new Error(code); value.code = code; value.reasonCode = code; return value; }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`; }