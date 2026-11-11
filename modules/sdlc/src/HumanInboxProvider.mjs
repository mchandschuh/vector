export const SDLC_HUMAN_INBOX_PROVIDER_ID = 'sdlc.human-inbox';
export const SDLC_HUMAN_INBOX_PROVIDER_VERSION = '1.0.0';

/** Deterministic inbox and human-only transition evaluator; graph results remain non-authoritative. */
export const sdlcHumanInboxProvider = Object.freeze({
  providerId: SDLC_HUMAN_INBOX_PROVIDER_ID,
  version: SDLC_HUMAN_INBOX_PROVIDER_VERSION,
  list(questions, context = {}) {
    const visible = (questions ?? []).filter((question) => question.namespace === context.namespace && question.state === 'open' && question.intendedAnswerer?.kind === 'human').sort((left, right) => priority(right) - priority(left) || String(left.questionId).localeCompare(String(right.questionId)));
    return Object.freeze({ provider: { id: SDLC_HUMAN_INBOX_PROVIDER_ID, version: SDLC_HUMAN_INBOX_PROVIDER_VERSION }, questions: Object.freeze(visible), watermark: context.watermark ?? null, authority: 'human-only', nonAuthority: 'Inbox ordering is commentary; only an attributed human transition changes a clarification record.' });
  },
  transition(question, action) {
    if (!isObject(question) || question.state !== 'open') return reject('QUESTION_NOT_OPEN');
    if (!isObject(action?.actor) || action.actor.kind !== 'human') return reject('HUMAN_ACTOR_REQUIRED');
    if (action.actor.id !== question.intendedAnswerer?.id) return reject('HUMAN_AUTHORITY_MISMATCH');
    if (!['answer', 'defer', 'reject'].includes(action.kind)) return reject('QUESTION_ACTION_INVALID');
    const state = action.kind === 'answer' ? 'answered' : action.kind === 'defer' ? 'deferred' : 'rejected';
    return Object.freeze({ status: 'accepted', state, questionId: question.questionId, actor: action.actor, invalidates: Object.freeze(question.affectedRefs ?? []), readinessReevaluation: action.kind === 'answer' });
  },
});
function priority(question) { return question.required === true ? 2 : 1; }
function reject(reason) { return Object.freeze({ status: 'rejected', state: 'unchanged', reasons: Object.freeze([reason]), readinessReevaluation: false }); }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }