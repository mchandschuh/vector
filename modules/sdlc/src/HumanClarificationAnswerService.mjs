import { createHash } from 'node:crypto';
import { SuccessorPackageService } from './SuccessorPackageService.mjs';
import { SDLC_AGENT_CLARIFICATION_EXTENSION } from './AgentClarificationService.mjs';

const LANGUAGES = new Map([
  ['javascript', 'javascript'], ['js', 'javascript'], ['node', 'javascript'],
  ['python', 'python'], ['py', 'python'],
]);

/** Durable SDLC human-answer coordinator. Queue and lease authority remain generic Workflow concerns. */
export class HumanClarificationAnswerService {
  constructor(records, waits, reconciliation, successors = undefined, clock = () => new Date()) {
    this.records = records;
    this.waits = waits;
    this.reconciliation = reconciliation;
    this.successors = successors ?? new SuccessorPackageService(records, undefined, clock);
    this.clock = clock;
  }

  async answer(input) {
    validateInput(input);
    const record = await this.current(input.clarificationRef);
    validateRecord(record, input);
    const question = (record.payload.questions ?? []).find((value) => value.questionId === input.questionId);
    if (record.payload.intendedAnswerer?.kind !== 'human' || record.payload.intendedAnswerer.id !== input.actor.id) throw error('SDLC_CLARIFICATION_HUMAN_AUTHORITY_MISMATCH');
    const language = normalizeLanguage(input.selectedLanguage, question, record.payload.extensions?.['sdlc.clarification-workflow']?.languagePolicy);
    const digest = answerDigest(input, language);
    const prior = record.payload.extensions?.['sdlc.human-answer']?.answerRequests?.[input.sourceIdempotencyKey];
    if (prior) {
      if (prior.answerDigest !== digest || prior.sourceAuthority !== input.sourceAuthority) throw error('SDLC_CLARIFICATION_SOURCE_CONFLICT');
      return Object.freeze({ status: 'unchanged', ...await replayResult(prior, record, input, this.waits, this.reconciliation) });
    }
    if (!sameRef(refFromRecord(record), input.clarificationRef)) throw error('SDLC_CLARIFICATION_REFERENCE_STALE');
    if (!question || question.state !== 'open') throw error('SDLC_CLARIFICATION_QUESTION_NOT_OPEN');
    if (input.expectedVersion !== record.currentVersion) throw error('SDLC_CLARIFICATION_VERSION_CONFLICT');
    if (!sameRef(input.waitRef, record.payload.extensions?.[SDLC_AGENT_CLARIFICATION_EXTENSION]?.waitRef)) throw error('SDLC_CLARIFICATION_WAIT_MISMATCH');
    const wait = await this.waits.get(input.waitId);
    if (!wait || wait.waitId !== input.waitId || wait.attemptId !== input.attemptId || !['waiting', 'satisfied'].includes(wait.state)) throw error('SDLC_CLARIFICATION_WAIT_NOT_OPEN');
    if (!sameCondition(wait.condition, input.condition)) throw error('SDLC_CLARIFICATION_CONDITION_MISMATCH');

    const successor = await this.successors.materialize({
      namespace: record.namespace,
      clarificationRef: input.clarificationRef,
      targetRef: input.targetRef,
      questionId: input.questionId,
      answer: input.answer,
      selectedLanguage: language,
      languagePolicy: record.payload.extensions?.['sdlc.clarification-workflow']?.languagePolicy ?? input.languagePolicy,
      predecessorRefs: input.predecessorRefs,
      predecessorWorkPayload: input.predecessorWorkPayload,
      successorInputs: input.successorInputs,
      successorRefs: input.successorRefs,
      executionRequirement: input.executionRequirement,
      sourceIdempotencyKey: input.sourceIdempotencyKey,
    });
    const answeredPayload = structuredClone(record.payload);
    const answeredQuestion = answeredPayload.questions.find((value) => value.questionId === input.questionId);
    answeredQuestion.state = 'answered';
    answeredQuestion.answer = { value: input.answer, answeredBy: input.actor, answeredAt: this.clock().toISOString(), language: language, explanation: input.explanation };
    answeredPayload.status = answeredPayload.questions.some((value) => value.state === 'open') ? 'partially-answered' : 'answered';
    answeredPayload.extensions = {
      ...(answeredPayload.extensions ?? {}),
      'sdlc.human-answer': {
        ...(answeredPayload.extensions?.['sdlc.human-answer'] ?? {}),
        answerRequests: {
          ...(answeredPayload.extensions?.['sdlc.human-answer']?.answerRequests ?? {}),
          [input.sourceIdempotencyKey]: { answerDigest: digest, sourceAuthority: input.sourceAuthority, successor, reconciliationStatus: 'pending', answerRef: null, condition: { waitId: input.waitId, attemptId: input.attemptId, state: 'satisfied', sourceIdempotencyKey: `${input.sourceIdempotencyKey}:condition` } },
        },
      },
    };
    const updated = await this.records.update(record.logicalId, { expectedVersion: input.expectedVersion, payload: answeredPayload, changeReason: 'human clarification answer' }, record.namespace);
    const satisfied = wait.state === 'satisfied' ? wait : await this.waits.satisfy({ waitId: input.waitId, attemptId: input.attemptId, condition: input.condition, sourceAuthority: 'sdlc.human-answer', sourceIdempotencyKey: `${input.sourceIdempotencyKey}:condition`, resumeAttempt: false });
    const notification = this.reconciliation ? await this.reconciliation.reconcileBatch({ maxTargets: 1, targetRefs: [successor.targetRef], batchKey: `${input.sourceIdempotencyKey}:reconcile` }) : { status: 'pending', delegated: false };
    const result = Object.freeze({ answerRef: refFromRecord(updated), successor, condition: { waitId: satisfied.waitId, attemptId: satisfied.attemptId, state: satisfied.state, sourceIdempotencyKey: `${input.sourceIdempotencyKey}:condition` }, readiness: { status: 'pending', reconciliation: notification } });
    answeredPayload.extensions['sdlc.human-answer'].answerRequests[input.sourceIdempotencyKey] = { ...answeredPayload.extensions['sdlc.human-answer'].answerRequests[input.sourceIdempotencyKey], reconciliationStatus: 'delivered', answerRef: result.answerRef };
    await this.records.update(record.logicalId, { expectedVersion: updated.currentVersion ?? updated.version, payload: answeredPayload, changeReason: 'human clarification condition delivery receipt' }, record.namespace);
    return Object.freeze({ status: 'created', ...result });
  }

  async current(ref) {
    try { return await this.records.get(ref.logicalId, ref.namespace); } catch (cause) { if (cause?.code === 'NOT_FOUND') throw error('SDLC_CLARIFICATION_NOT_FOUND'); throw cause; }
  }
}

export function normalizeLanguage(value, question = {}, policy = undefined) {
  const normalized = LANGUAGES.get(String(value ?? '').trim().toLowerCase());
  const aliases = Array.isArray(policy?.aliases) ? policy.aliases.map((entry) => LANGUAGES.get(String(entry).toLowerCase()) ?? String(entry).toLowerCase()) : [];
  const allowed = policy?.allowedLanguages ?? policy?.allowed ?? question.allowedAnswers;
  if (!normalized || (Array.isArray(allowed) && !allowed.map((entry) => LANGUAGES.get(String(entry).toLowerCase()) ?? String(entry).toLowerCase()).includes(normalized))) throw error('SDLC_CLARIFICATION_LANGUAGE_INVALID');
  return normalized;
}

function validateInput(input) {
  if (!input || !isObject(input.actor) || input.actor.kind !== 'human' || !nonEmpty(input.actor.id)) throw error('SDLC_CLARIFICATION_HUMAN_REQUIRED');
  if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 1 || !nonEmpty(input.questionId) || !nonEmpty(input.waitId) || !nonEmpty(input.attemptId) || !nonEmpty(input.sourceAuthority) || !nonEmpty(input.sourceIdempotencyKey) || !validRef(input.clarificationRef) || !validRef(input.targetRef) || !validRef(input.waitRef) || !isObject(input.condition) || !isObject(input.predecessorRefs) || !isObject(input.successorInputs)) throw error('SDLC_CLARIFICATION_REQUIRED_INPUT');
  if (input.clarificationRef.namespace !== input.targetRef.namespace || input.clarificationRef.namespace !== input.waitRef.namespace || input.clarificationRef.namespace !== input.predecessorRefs.workItem?.namespace) throw error('SDLC_CLARIFICATION_NAMESPACE_MISMATCH');
  if ('queue' in input || 'lease' in input || 'session' in input || 'acceptance' in input) throw error('SDLC_CLARIFICATION_FORBIDDEN_MUTATION');
}
function validateRecord(record, input) { if (!record || record.namespace !== input.clarificationRef.namespace || record.logicalType !== 'clarification-request' || record.payload?.status === 'cancelled' || record.payload?.status === 'rejected' || record.payload?.status === 'deferred') throw error('SDLC_CLARIFICATION_NOT_OPEN'); }
function sameRef(left, right) { return Boolean(left && right && left.namespace === right.namespace && left.logicalId === right.logicalId && left.recordId === right.recordId && left.version === right.version); }
function sameCondition(left, right) { return left.conditionId === right.conditionId && left.conditionVersion === right.conditionVersion && left.conditionDigest === right.conditionDigest; }
function answerDigest(input, language) { return `sha256:${createHash('sha256').update(canonical({ clarificationRef: input.clarificationRef, questionId: input.questionId, answer: input.answer, language, sourceIdempotencyKey: input.sourceIdempotencyKey })).digest('hex')}`; }
async function replayResult(prior, record, input, waits, reconciliation) {
  const wait = await waits.get(input.waitId);
  if (!wait || wait.attemptId !== input.attemptId || !sameCondition(wait.condition, input.condition) || ['cancelled', 'expired'].includes(wait.state)) throw error('SDLC_CLARIFICATION_WAIT_NOT_OPEN');
  if (wait.state === 'satisfied' && prior.reconciliationStatus === 'delivered') return { answerRef: prior.answerRef ?? refFromRecord(record), successor: prior.successor, condition: prior.condition, readiness: { status: 'pending', replayed: true } };
  const condition = await waits.satisfy({ waitId: input.waitId, attemptId: input.attemptId, condition: input.condition, sourceAuthority: 'sdlc.human-answer', sourceIdempotencyKey: `${input.sourceIdempotencyKey}:condition`, resumeAttempt: false });
  const notification = reconciliation ? await reconciliation.reconcileBatch({ maxTargets: 1, targetRefs: [prior.successor.targetRef], batchKey: `${input.sourceIdempotencyKey}:reconcile` }) : { status: 'pending', delegated: false };
  return { answerRef: prior.answerRef ?? refFromRecord(record), successor: prior.successor, condition: { waitId: condition.waitId, attemptId: condition.attemptId, state: condition.state, sourceIdempotencyKey: `${input.sourceIdempotencyKey}:condition` }, readiness: { status: 'pending', reconciliation: notification, replayed: true } };
}
function refFromRecord(record) { return { namespace: record.namespace, logicalId: record.logicalId, recordId: record.recordId ?? record.currentRecordId, version: record.version ?? record.currentVersion }; }
function validRef(value) { return isObject(value) && nonEmpty(value.namespace) && nonEmpty(value.logicalId) && nonEmpty(value.recordId) && Number.isInteger(value.version) && value.version > 0; }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function error(code) { const value = new Error(code); value.code = code; value.reasonCode = code; return value; }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`; }