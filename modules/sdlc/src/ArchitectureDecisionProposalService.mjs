import { createHash } from 'node:crypto';

const EXTENSION = 'sdlc.architecture-decision-proposal';
const DRIVER_EXTENSION = 'sdlc.architecture-drivers';
const DECISION_KINDS = new Set(['architecture', 'technology']);
const ALTERNATIVE_OUTCOMES = new Set(['deferred', 'rejected']);
const DIGEST = /^sha256:[0-9a-f]{64}$/u;
const MAX_TEXT = 4000;

export const architectureDecisionProposalInputSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'SDLC architecture decision proposal input',
  description: 'Closed proposal-only materialization over an existing decision. It never selects or accepts an architecture.',
  type: 'object', additionalProperties: false,
  required: ['decisionRef', 'sourceIdempotencyKey', 'proposal'],
  properties: {
    decisionRef: exactRef('Exact current architecture or technology decision record.'),
    sourceIdempotencyKey: { type: 'string', minLength: 1, maxLength: 256 },
    proposal: {
      type: 'object', additionalProperties: false, required: ['summary', 'alternatives', 'producer', 'finalizationAuthority'],
      properties: {
        summary: { type: 'string', minLength: 1, maxLength: MAX_TEXT },
        alternatives: { type: 'array', minItems: 1, maxItems: 10, items: alternativeSchema() },
        producer: { type: 'object', additionalProperties: false, required: ['roleId', 'profileId', 'profileDeclarationVersion', 'policyVersion', 'contextDigest'], properties: { roleId: { type: 'string', minLength: 1 }, profileId: { type: 'string', minLength: 1 }, profileDeclarationVersion: { type: 'integer', minimum: 1 }, policyVersion: { type: 'string', minLength: 1 }, contextDigest: { type: 'string', pattern: '^sha256:[0-9a-f]{64}$' } } },
        finalizationAuthority: { type: 'object', additionalProperties: false, required: ['kind', 'id'], properties: { kind: { type: 'string', enum: ['human', 'policy'] }, id: { type: 'string', minLength: 1 } } },
      },
    },
  },
};

export class ArchitectureDecisionProposalError extends Error {
  constructor(reasonCode, message) { super(message); this.name = 'ArchitectureDecisionProposalError'; this.code = `SDLC_ARCHITECTURE_DECISION_PROPOSAL_${reasonCode}`; this.reasonCode = reasonCode; }
}

export class ArchitectureDecisionProposalService {
  constructor(records) {
    if (!records || typeof records.get !== 'function' || typeof records.update !== 'function') fail('RECORDS_FACADE_REQUIRED', 'Architecture decision proposals require the generic records façade.');
    this.records = records;
  }

  async apply(input, { namespace } = {}) {
    const normalized = normalizeInput(input, namespace);
    const decision = await this.get(normalized.decisionRef);
    if (decision.logicalType !== 'decision' || !DECISION_KINDS.has(decision.payload?.kind)) fail('DECISION_INVALID', 'The target must be an architecture or technology decision record.');
    const current = await this.currentRef(decision);
    if (!sameRef(current, normalized.decisionRef)) fail('DECISION_STALE', 'The decision reference is not current.');
    if (decision.payload?.status === 'accepted') fail('DECISION_ALREADY_ACCEPTED', 'An accepted decision cannot receive proposal material.');
    const drivers = decision.payload?.extensions?.[DRIVER_EXTENSION]?.drivers ?? [];
    const exactSources = collectSources(normalized.proposal.alternatives);
    await this.validateSources(exactSources);
    const requestDigest = digest({ decisionScope: { namespace: normalized.decisionRef.namespace, logicalId: normalized.decisionRef.logicalId }, proposal: normalized.proposal });
    const prior = decision.payload?.extensions?.[EXTENSION]?.requests?.[normalized.sourceIdempotencyKey];
    if (prior) {
      if (prior.requestDigest !== requestDigest) fail('IDEMPOTENCY_CONFLICT', 'The proposal source key was already used for different content.');
      return result('unchanged', decision, normalized.proposal, requestDigest, true, prior.completeness);
    }
    const missingDriverIds = materialDriverGaps(drivers, exactSources);
    const completeness = missingDriverIds.length ? 'incomplete' : 'complete';
    const blockers = missingDriverIds.map((driverId) => ({ code: 'MATERIAL_DRIVER_UNCOVERED', driverId, message: `No proposal alternative cites material driver ${driverId}.` }));
    const extension = decision.payload?.extensions?.[EXTENSION];
    const payload = structuredClone(decision.payload);
    payload.status = 'proposed';
    payload.alternatives = normalized.proposal.alternatives.map((alternative) => ({ id: alternative.id, summary: alternative.description, outcome: alternative.outcome, rationale: alternative.rationale }));
    payload.consequences = normalized.proposal.alternatives.flatMap((alternative) => alternative.tradeOffs.map((statement, index) => ({ id: `CON-${alternative.id.slice(4)}-${index + 1}`, statement, kind: 'tradeoff' })));
    payload.extensions = { ...(payload.extensions ?? {}), [EXTENSION]: { version: 1, completeness, blockers, summary: normalized.proposal.summary, alternatives: normalized.proposal.alternatives, sourceRefs: exactSources, producer: normalized.proposal.producer, finalizationAuthority: normalized.proposal.finalizationAuthority, sourceDigest: digest(exactSources), requests: { ...(extension?.requests ?? {}), [normalized.sourceIdempotencyKey]: { requestDigest, completeness } } } };
    const updated = await this.records.update(decision.logicalId, { expectedVersion: decision.currentVersion ?? decision.version, payload, changeReason: 'architecture decision proposal materialized' }, decision.namespace);
    return result('created', updated, normalized.proposal, requestDigest, false, completeness, blockers);
  }

  async get(source) { try { return await this.records.get(source.logicalId, source.namespace); } catch (error) { if (error?.code === 'NOT_FOUND') fail('DECISION_NOT_FOUND', `Decision ${source.logicalId} was not found.`); throw error; } }
  async currentRef(record) { if (record.currentRecordId || record.recordId) return { namespace: record.namespace, logicalId: record.logicalId, recordId: record.currentRecordId ?? record.recordId, version: record.currentVersion ?? record.version }; if (typeof this.records.getHistory !== 'function') fail('CURRENT_REF_UNAVAILABLE', 'The current decision reference is unavailable.'); const history = await this.records.getHistory(record.logicalId, record.namespace); const current = history.find((entry) => entry.isCurrent) ?? history.at(-1); if (!current) fail('DECISION_NOT_FOUND', 'The decision has no current version.'); return { namespace: current.namespace, logicalId: current.logicalId, recordId: current.recordId, version: current.version }; }
  async validateSources(sources) { for (const source of sources) { const record = await this.get(source); const current = await this.currentRef(record); if (!sameRef(current, source)) fail('SOURCE_STALE', `Source ${source.logicalId} is not current.`); if (!['requirement', 'planning-issue', 'decision'].includes(record.logicalType)) fail('SOURCE_TYPE_INVALID', `Source ${source.logicalId} is not an allowed architecture source.`); } }
}

export function validateArchitectureDecisionProposal(input, { namespace } = {}) { const normalized = normalizeInput(input, namespace); return Object.freeze({ status: 'valid', persisted: false, selected: false, finalized: false, ready: false, proposal: normalized.proposal, digest: digest(normalized.proposal) }); }

function result(status, record, proposal, requestDigest, replayed, completeness, blockers = []) { return Object.freeze({ status, persisted: status !== 'unchanged', replayed, selected: false, finalized: false, ready: false, completeness, blockers: Object.freeze(blockers), decision: { namespace: record.namespace, logicalId: record.logicalId, recordId: record.currentRecordId ?? record.recordId, version: record.currentVersion ?? record.version }, proposal, requestDigest }); }
function normalizeInput(input, namespace) { if (!isObject(input)) fail('INPUT_INVALID', 'Architecture decision proposal input must be an object.'); if (Object.keys(input).some((key) => !['decisionRef', 'sourceIdempotencyKey', 'proposal'].includes(key))) fail('UNKNOWN_FIELD', 'Architecture decision proposal contains an unsupported field.'); if (!text(input.sourceIdempotencyKey)) fail('IDEMPOTENCY_KEY_INVALID', 'sourceIdempotencyKey is required.'); const decisionRef = exact(input.decisionRef, namespace, 'decisionRef'); if (!isObject(input.proposal) || Object.keys(input.proposal).some((key) => !['summary', 'alternatives', 'producer', 'finalizationAuthority'].includes(key))) fail('PROPOSAL_INVALID', 'Proposal contains unsupported fields.'); if (!text(input.proposal.summary)) fail('SUMMARY_INVALID', 'Proposal summary is required.'); return { decisionRef, sourceIdempotencyKey: input.sourceIdempotencyKey.trim(), proposal: { summary: input.proposal.summary.trim(), alternatives: normalizeAlternatives(input.proposal.alternatives, namespace), producer: normalizeProducer(input.proposal.producer), finalizationAuthority: normalizeAuthority(input.proposal.finalizationAuthority) } }; }
function normalizeAlternatives(value, namespace) { if (!Array.isArray(value) || value.length === 0 || value.length > 10) fail('ALTERNATIVES_INVALID', 'Proposal requires one to ten alternatives.'); const ids = new Set(); return value.map((item) => { if (!isObject(item) || !/^ALT-[A-Za-z0-9][A-Za-z0-9._-]*$/u.test(item.id ?? '') || ids.has(item.id) || !text(item.description) || !ALTERNATIVE_OUTCOMES.has(item.outcome ?? 'deferred')) fail('ALTERNATIVE_INVALID', 'Alternatives require unique ALT IDs, descriptions, and only deferred or rejected outcomes.'); ids.add(item.id); return { id: item.id, description: item.description.trim(), outcome: item.outcome ?? 'deferred', rationale: text(item.rationale) ? item.rationale.trim() : undefined, tradeOffs: strings(item.tradeOffs, 'tradeOffs'), assumptions: strings(item.assumptions, 'assumptions'), requiredSpikes: strings(item.requiredSpikes, 'requiredSpikes'), sourceRefs: (item.sourceRefs ?? []).map((ref) => exact(ref, namespace, 'sourceRef')) }; }); }
function normalizeProducer(value) { if (!isObject(value) || !text(value.roleId) || !text(value.profileId) || !Number.isInteger(value.profileDeclarationVersion) || value.profileDeclarationVersion < 1 || !text(value.policyVersion) || !DIGEST.test(value.contextDigest)) fail('PRODUCER_INVALID', 'Producer provenance is incomplete.'); return { roleId: value.roleId.trim(), profileId: value.profileId.trim(), profileDeclarationVersion: value.profileDeclarationVersion, policyVersion: value.policyVersion.trim(), contextDigest: value.contextDigest }; }
function normalizeAuthority(value) { if (!isObject(value) || !['human', 'policy'].includes(value.kind) || !text(value.id)) fail('AUTHORITY_INVALID', 'Finalization authority must be named human or policy authority.'); return { kind: value.kind, id: value.id.trim() }; }
function collectSources(alternatives) { return [...new Map(alternatives.flatMap((alternative) => alternative.sourceRefs).map((ref) => [key(ref), ref])).values()].sort(compare); }
function materialDriverGaps(drivers, sources) { return drivers.filter((driver) => !sources.some((source) => driver.sources?.some((entry) => sameRef(entry.ref, source)))).map((driver) => driver.id); }
function strings(value, field) { if (!Array.isArray(value) || value.length > 20 || value.some((item) => !text(item) || item.length > MAX_TEXT)) fail('FIELD_INVALID', `${field} must contain bounded non-empty strings.`); return [...new Set(value.map((item) => item.trim()))].sort(); }
function exact(value, namespace, field) { if (!isObject(value) || !text(value.namespace) || !text(value.logicalId) || !text(value.recordId) || !Number.isInteger(value.version) || value.version < 1) fail(`${field.toUpperCase()}_INVALID`, `${field} requires an exact immutable reference.`); if (namespace && value.namespace !== namespace) fail('NAMESPACE_MISMATCH', `${field} must remain in the selected namespace.`); return { namespace: value.namespace.trim(), logicalId: value.logicalId.trim(), recordId: value.recordId.trim(), version: value.version }; }
function exactRef(description) { return { type: 'object', additionalProperties: false, description, required: ['namespace', 'logicalId', 'recordId', 'version'], properties: { namespace: { type: 'string', minLength: 1 }, logicalId: { type: 'string', minLength: 1 }, recordId: { type: 'string', minLength: 1 }, version: { type: 'integer', minimum: 1 } } }; }
function alternativeSchema() { return { type: 'object', additionalProperties: false, required: ['id', 'description', 'tradeOffs', 'assumptions', 'requiredSpikes', 'sourceRefs'], properties: { id: { type: 'string', pattern: '^ALT-[A-Za-z0-9][A-Za-z0-9._-]*$' }, description: { type: 'string', minLength: 1, maxLength: MAX_TEXT }, outcome: { type: 'string', enum: ['deferred', 'rejected'] }, rationale: { type: 'string', maxLength: MAX_TEXT }, tradeOffs: { type: 'array', maxItems: 20, items: { type: 'string', minLength: 1, maxLength: MAX_TEXT } }, assumptions: { type: 'array', maxItems: 20, items: { type: 'string', minLength: 1, maxLength: MAX_TEXT } }, requiredSpikes: { type: 'array', maxItems: 20, items: { type: 'string', minLength: 1, maxLength: MAX_TEXT } }, sourceRefs: { type: 'array', minItems: 1, maxItems: 20, items: exactRef('Exact current requirement, risk, or driver source.') } } }; }
function key(ref) { return `${ref.namespace}\u0000${ref.logicalId}\u0000${ref.recordId}\u0000${ref.version}`; }
function compare(left, right) { return key(left).localeCompare(key(right)); }
function sameRef(left, right) { return key(left) === key(right); }
function digest(value) { return `sha256:${createHash('sha256').update(canonical(value), 'utf8').digest('hex')}`; }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, child]) => `${JSON.stringify(k)}:${canonical(child)}`).join(',')}}`; }
function text(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function fail(reasonCode, message) { throw new ArchitectureDecisionProposalError(reasonCode, message); }