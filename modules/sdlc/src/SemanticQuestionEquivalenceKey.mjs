import { createHash } from 'node:crypto';

const ISSUE_KINDS = ['assumption', 'ambiguity', 'contradiction'];
const ANSWER_DOMAINS = ['free-text', 'boolean', 'choice', 'number', 'date', 'reference'];
const KEY_VERSION = '1.0.0';

export const semanticQuestionEquivalenceInputSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema', title: 'SDLC semantic question-equivalence key input', description: 'Closed companion identity for an existing clarification-request question; it prevents semantically duplicate questions without creating or mutating clarification records.', type: 'object', additionalProperties: false, required: ['issueKind', 'decisionTarget', 'requestedField', 'affectedRefs', 'answerDomain', 'policyVersion', 'prompt'], properties: {
    issueKind: { type: 'string', enum: ISSUE_KINDS, description: 'Governed issue kind contributing to semantic identity.' },
    decisionTarget: { type: 'string', minLength: 1, description: 'Normalized semantic decision target, such as intended users or latency threshold.' },
    requestedField: { type: 'string', minLength: 1, description: 'Normalized field/choice requested from the human.' },
    affectedRefs: { type: 'array', maxItems: 32, items: { $ref: '#/$defs/ref' }, description: 'Exact affected semantic refs; version changes produce a different key.' },
    answerDomain: { type: 'string', enum: ANSWER_DOMAINS, description: 'Bounded answer domain used to prevent incompatible question reuse.' },
    policyVersion: { type: 'string', minLength: 1, description: 'Exact ambiguity/question policy version.' },
    prompt: { type: 'string', minLength: 1, maxLength: 2000, description: 'Human-facing wording; whitespace/case/punctuation differences are normalized but semantic fields remain authoritative.' },
    questionId: { type: 'string', minLength: 1, description: 'Existing clarification questionId retained as a companion caller identity; it is not replaced by this key.' },
  }, $defs: { ref: { type: 'object', additionalProperties: false, required: ['namespace', 'logicalId', 'recordId', 'version'], description: 'Exact immutable affected record reference.', properties: { namespace: { type: 'string', minLength: 1, description: 'Reference namespace.' }, logicalId: { type: 'string', minLength: 1, description: 'Reference logical identity.' }, recordId: { type: 'string', minLength: 1, description: 'Reference record version identity.' }, version: { type: 'integer', minimum: 1, description: 'Positive reference version.' } } } },
  examples: [{ issueKind: 'ambiguity', decisionTarget: 'performance', requestedField: 'latency threshold', affectedRefs: [{ namespace: 'team', logicalId: 'feature.1', recordId: 'feature-v1', version: 1 }], answerDomain: 'number', policyVersion: 'phase09-ambiguity@1.0.0', prompt: 'What maximum latency is acceptable?', questionId: 'latency-threshold' }],
  'x-negativeExamples': [{ name: 'unknown-answer-domain', data: { answerDomain: 'model-confidence' }, reason: 'Answer domain is closed to the supported clarification formats.' }, { name: 'approval-like-field', data: { approved: true }, reason: 'The companion key input rejects approval authority fields.' }],
};

export function createSemanticQuestionEquivalenceKey(input) {
  const normalized = normalize(input); const canonical = { keyVersion: KEY_VERSION, issueKind: normalized.issueKind, decisionTarget: normalized.decisionTarget, requestedField: normalized.requestedField, affectedRefs: normalized.affectedRefs, answerDomain: normalized.answerDomain, policyVersion: normalized.policyVersion, prompt: normalized.prompt };
  return Object.freeze({ keyVersion: KEY_VERSION, equivalenceKey: `sha256:${createHash('sha256').update(canonicalJson(canonical), 'utf8').digest('hex')}`, canonical, companionQuestionId: normalized.questionId ?? null, authoritative: false, createsQuestion: false, persists: false });
}

function normalize(input) { if (!isObject(input)) fail('INPUT_INVALID', 'Semantic question key input must be an object.'); const allowed = new Set(['issueKind', 'decisionTarget', 'requestedField', 'affectedRefs', 'answerDomain', 'policyVersion', 'prompt', 'questionId']); if (Object.keys(input).some((key) => !allowed.has(key))) fail('UNKNOWN_FIELD', 'Semantic question key input contains an unsupported authority field.'); if (!ISSUE_KINDS.includes(input.issueKind)) fail('ISSUE_KIND_INVALID', 'Issue kind is outside the closed vocabulary.'); if (!ANSWER_DOMAINS.includes(input.answerDomain)) fail('ANSWER_DOMAIN_INVALID', 'Answer domain is outside the closed vocabulary.'); if (!nonEmpty(input.decisionTarget) || !nonEmpty(input.requestedField) || !nonEmpty(input.policyVersion) || !nonEmpty(input.prompt)) fail('INPUT_INVALID', 'Semantic question key requires non-empty semantic fields.'); if (!Array.isArray(input.affectedRefs) || input.affectedRefs.length > 32) fail('AFFECTED_REFS_INVALID', 'Affected refs must be a bounded array.'); return { issueKind: input.issueKind, decisionTarget: normalizeText(input.decisionTarget), requestedField: normalizeText(input.requestedField), affectedRefs: input.affectedRefs.map(exactRef).sort(compareRefs), answerDomain: input.answerDomain, policyVersion: input.policyVersion.trim(), prompt: normalizePrompt(input.prompt), questionId: input.questionId === undefined ? undefined : String(input.questionId).trim() }; }
function normalizeText(value) { return value.trim().toLocaleLowerCase('en-US').replace(/\s+/gu, ' ').replace(/[.!?]+$/u, ''); }
function normalizePrompt(value) { return value.trim().toLocaleLowerCase('en-US').replace(/\s+/gu, ' ').replace(/[.!?]+$/u, ''); }
function exactRef(value) { if (!isObject(value) || !nonEmpty(value.namespace) || !nonEmpty(value.logicalId) || !nonEmpty(value.recordId) || !Number.isInteger(value.version) || value.version < 1) fail('REFERENCE_INVALID', 'Affected refs require exact immutable references.'); return { namespace: value.namespace, logicalId: value.logicalId, recordId: value.recordId, version: value.version }; }
function compareRefs(a, b) { return `${a.namespace}\u0000${a.logicalId}\u0000${a.recordId}\u0000${a.version}`.localeCompare(`${b.namespace}\u0000${b.logicalId}\u0000${b.recordId}\u0000${b.version}`); }
function canonicalJson(value) { if (value === null || typeof value === 'boolean' || typeof value === 'string' || typeof value === 'number') return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function fail(code, message) { const error = new Error(message); error.name = 'SemanticQuestionEquivalenceError'; error.code = `SDLC_SEMANTIC_QUESTION_${code}`; error.reasonCode = code; throw error; }

export { ANSWER_DOMAINS, ISSUE_KINDS, KEY_VERSION };