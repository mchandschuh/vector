import { createHash } from 'node:crypto';
import { getClarificationWorkflowExtension, SDLC_CLARIFICATION_TARGET_PROVIDER_ID, SDLC_CLARIFICATION_TARGET_PROVIDER_VERSION, validInput } from './ClarificationWorkflowTargetProvider.mjs';

export const sdlcClarificationWorkflowReadinessProvider = Object.freeze({
  providerId: SDLC_CLARIFICATION_TARGET_PROVIDER_ID,
  version: SDLC_CLARIFICATION_TARGET_PROVIDER_VERSION,
  async evaluateReadiness(target, records) {
    const clarification = await records.getExact(target.target);
    const input = getClarificationWorkflowExtension(clarification?.payload);
    if (!clarification || !['clarification-request', 'work-item'].includes(clarification.logicalType)) return decision(target, 'unverifiable', [{ code: 'TARGET_UNRESOLVABLE', refs: [target.target] }]);
    if (!validInput(input)) return decision(target, 'unverifiable', [{ code: 'CLARIFICATION_WORKFLOW_INPUT_INVALID', refs: [target.target] }]);
    const refs = [target.target, input.workItem, input.requirement, input.repository, input.attempt, input.wait, input.executionRequirement.profile];
    const resolved = await Promise.all(refs.map((ref) => records.getExact(ref)));
    const missing = refs.filter((_, index) => !resolved[index]);
    if (missing.length) return decision(target, 'unverifiable', [{ code: 'EXACT_INPUT_UNRESOLVABLE', refs: missing }]);
    if (clarification.logicalType === 'work-item' && input.phase === 'pre-question') return decision(target, 'auto-dispatch', []);
    if (clarification.logicalType !== 'clarification-request') return decision(target, 'unverifiable', [{ code: 'CLARIFICATION_WORKFLOW_PHASE_INVALID', refs: [target.target] }]);
    if (clarification.payload.status === 'cancelled') return decision(target, 'blocked', [{ code: 'CLARIFICATION_CANCELLED', refs: [target.target] }]);
    const openQuestions = (clarification.payload.questions ?? []).filter((question) => question.state === 'open');
    if (clarification.payload.status === 'open' && openQuestions.length) return decision(target, 'needs-human-question', [{ code: 'HUMAN_ANSWER_REQUIRED', refs: [target.target, input.wait] }]);
    if ((clarification.payload.questions ?? []).some((question) => question.answer?.answeredBy?.kind !== 'human')) return decision(target, 'blocked', [{ code: 'HUMAN_ANSWER_AUTHORITY_INVALID', refs: [target.target] }]);
    return decision(target, 'auto-dispatch', []);
  },
  async findDirtyTargets(notification) { return (notification.changedRefs ?? []).filter((ref) => ref?.logicalId?.startsWith('clarification_')); },
});

function decision(target, outcome, reasons) { return Object.freeze({ target, ...(target.executionRequirement ? { executionRequirement: target.executionRequirement } : {}), outcome, inputDigest: `sha256:${createHash('sha256').update(JSON.stringify({ target: target.target, outcome, reasons })).digest('hex')}`, policy: { id: 'sdlc.clarification-human-answer', version: '1.0.0' }, evaluator: { id: SDLC_CLARIFICATION_TARGET_PROVIDER_ID, version: SDLC_CLARIFICATION_TARGET_PROVIDER_VERSION }, reasons: Object.freeze(reasons.map((reason) => Object.freeze({ code: reason.code, refs: Object.freeze(reason.refs) }))), schedulingHint: Object.freeze({ priority: 0, tieBreaker: `${target.target.namespace}:${target.target.logicalId}:${target.target.recordId}:${target.target.version}` }) }); }
