import { createHash } from 'node:crypto';
import { evaluateRiskPolicy } from './RiskPolicyEvaluationContract.mjs';

const PROPOSAL = 'sdlc.architecture-decision-proposal';
const DRIVERS = 'sdlc.architecture-drivers';
const FINALIZATION = 'sdlc.architecture-selection-finalization';
const DECISION_KINDS = new Set(['architecture', 'technology']);
const SELECTION_POLICY = Object.freeze({ id: 'phase09-policy-decisions', version: '1.0.0' });
const MAX_TEXT = 4000;

const exactRefSchema = (description) => ({
  type: 'object', additionalProperties: false, description,
  required: ['namespace', 'logicalId', 'recordId', 'version'],
  properties: {
    namespace: { type: 'string', minLength: 1, description: 'Namespace containing the immutable record version.' },
    logicalId: { type: 'string', minLength: 1, description: 'Stable logical identity of the source record.' },
    recordId: { type: 'string', minLength: 1, description: 'Exact immutable physical record-version identity.' },
    version: { type: 'integer', minimum: 1, description: 'Positive immutable source version.' },
  },
});
const actorSchema = (description) => ({
  type: 'object', additionalProperties: false, description, required: ['kind', 'id'],
  properties: {
    kind: { type: 'string', const: 'human', description: 'Only named human selection is supported by the adopted P9-58 policy.' },
    id: { type: 'string', minLength: 1, description: 'Stable identity of the named human authority.' },
  },
});

export const architectureDecisionFinalizationInputSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'SDLC architecture decision finalization input',
  description: 'Closed named-human selection request. It creates an accepted decision successor, not risk acceptance, spike execution, readiness, or design state.',
  type: 'object', additionalProperties: false,
  required: ['decisionRef', 'productRef', 'sourceIdempotencyKey', 'selectedAlternativeId', 'authority', 'rationale', 'riskClassification', 'riskPolicy', 'spikeResults'],
  properties: {
    decisionRef: exactRefSchema('Exact current proposed architecture or technology decision containing the proposal.'),
    productRef: exactRefSchema('Exact current product that owns the requirements being finalized.'),
    sourceIdempotencyKey: { type: 'string', minLength: 1, maxLength: 256, description: 'Stable retry key for this exact selection request.' },
    selectedAlternativeId: { type: 'string', pattern: '^ALT-[A-Za-z0-9][A-Za-z0-9._-]*$', description: 'Existing deferred proposal alternative selected by the named human.', examples: ['ALT-local-first'] },
    authority: actorSchema('Human selection authority; must match the authority named by the proposal.'),
    riskAuthority: actorSchema('Separate human acknowledgment required for a P9-21 gated risk classification.'),
    rationale: { type: 'string', minLength: 1, maxLength: MAX_TEXT, description: 'Bounded human-authored rationale for selecting this exact alternative.' },
    riskClassification: {
      type: 'object', additionalProperties: false, description: 'Exact P9-20 classification input, independently re-evaluated by P9-21.',
      required: ['status', 'classification', 'productRef', 'inputRefs', 'policy', 'provenance', 'inputDigest', 'requiresHumanOrPolicyGate', 'authoritative', 'persistent'],
      properties: {
        status: { type: 'string', const: 'classified', description: 'Only a completed P9-20 classification may be evaluated.' },
        classification: { type: 'string', enum: ['unclassified', 'low-risk', 'privacy-sensitive', 'security-sensitive', 'high-impact', 'operationally-critical'], description: 'Closed P9-20 risk state; unclassified is fail-closed.' },
        productRef: exactRefSchema('Exact product version classified by P9-20.'),
        inputRefs: { type: 'array', minItems: 1, maxItems: 40, description: 'Exact source versions used to classify product risk.', items: exactRefSchema('Exact risk-classification input version.') },
        policy: { type: 'object', additionalProperties: false, description: 'P9-20 classification policy identity.', required: ['id', 'version', 'digest'], properties: { id: { type: 'string', minLength: 1, description: 'Classification policy identity.' }, version: { type: 'string', minLength: 1, description: 'Classification policy version.' }, digest: { type: 'string', pattern: '^sha256:[0-9a-f]{64}$', description: 'Full digest of the classification policy.', examples: [`sha256:${'a'.repeat(64)}`] } } },
        provenance: { type: 'object', additionalProperties: false, description: 'Bounded P9-20 producer and context provenance.', required: ['producer', 'policyVersion', 'contextDigest'], properties: { producer: { type: 'string', minLength: 1, description: 'Deterministic classification producer identity.' }, policyVersion: { type: 'string', minLength: 1, description: 'Policy version used by the classifier.' }, contextDigest: { type: 'string', pattern: '^sha256:[0-9a-f]{64}$', description: 'Digest of exact classification context.', examples: [`sha256:${'b'.repeat(64)}`] } } },
        inputDigest: { type: 'string', pattern: '^sha256:[0-9a-f]{64}$', description: 'P9-20 exact input digest.', examples: [`sha256:${'c'.repeat(64)}`] },
        requiresHumanOrPolicyGate: { type: 'boolean', description: 'True means the classification cannot use the explicit low-risk path.' },
        authoritative: { const: false, description: 'Classification is not risk acceptance.' },
        persistent: { const: false, description: 'Classification result itself is not persisted.' },
      },
    },
    riskPolicy: {
      type: 'object', additionalProperties: false, description: 'Exact adopted P9-21 rules; selection cannot weaken a required gate.',
      required: ['id', 'version', 'digest', 'dispositions', 'humanAuthority'],
      properties: {
        id: { type: 'string', minLength: 1, description: 'Adopted risk-policy identity.' },
        version: { type: 'string', minLength: 1, description: 'Exact risk-policy version.' },
        digest: { type: 'string', pattern: '^sha256:[0-9a-f]{64}$', description: 'Full policy digest.', examples: [`sha256:${'d'.repeat(64)}`] },
        dispositions: { type: 'object', additionalProperties: false, description: 'Closed P9-21 classification dispositions.', required: ['lowRisk', 'unclassified', 'policySensitive', 'highImpact'], properties: { lowRisk: { type: 'string', const: 'continue', description: 'Only explicit low risk may continue.' }, unclassified: { type: 'string', const: 'remain-unclassified', description: 'Unclassified remains blocked.' }, policySensitive: { type: 'string', const: 'require-human-review', description: 'Sensitive classifications require review.' }, highImpact: { type: 'string', const: 'require-human-review', description: 'High-impact classifications require review.' } } },
        humanAuthority: actorSchema('Named P9-21 risk authority required for a gated classification.'),
      },
    },
    spikeResults: { type: 'array', maxItems: 20, description: 'Exact current references to human-reviewed results for required selected-alternative spikes; P9-58 does not execute spikes.', items: { type: 'object', additionalProperties: false, required: ['spike', 'result', 'sourceRefs'], properties: { spike: { type: 'string', minLength: 1, maxLength: MAX_TEXT, description: 'Required spike copied exactly from the selected alternative.' }, result: { type: 'string', minLength: 1, maxLength: MAX_TEXT, description: 'Bounded human-reviewed outcome; not host-observed execution evidence.' }, sourceRefs: { type: 'array', minItems: 1, maxItems: 10, description: 'Exact current records supporting the result.', items: exactRefSchema('Exact immutable spike-result source.') } } } },
  },
  examples: [{ decisionRef: { namespace: 'team', logicalId: 'decision.architecture', recordId: 'rec-decision-v1', version: 1 }, productRef: { namespace: 'team', logicalId: 'feature.portal', recordId: 'rec-feature-v1', version: 1 }, sourceIdempotencyKey: 'selection-1', selectedAlternativeId: 'ALT-local-first', authority: { kind: 'human', id: 'architecture-board' }, rationale: 'The named board selected this option.', riskClassification: { status: 'classified', classification: 'low-risk', productRef: { namespace: 'team', logicalId: 'feature.portal', recordId: 'rec-feature-v1', version: 1 }, inputRefs: [{ namespace: 'team', logicalId: 'risk.portal', recordId: 'rec-risk-v1', version: 1 }], policy: { id: 'risk-classification', version: '1.0.0', digest: `sha256:${'a'.repeat(64)}` }, provenance: { producer: 'sdlc.risk-classifier', policyVersion: '1.0.0', contextDigest: `sha256:${'b'.repeat(64)}` }, inputDigest: `sha256:${'c'.repeat(64)}`, requiresHumanOrPolicyGate: false, authoritative: false, persistent: false }, riskPolicy: { id: 'risk-policy', version: '1.0.0', digest: `sha256:${'d'.repeat(64)}`, dispositions: { lowRisk: 'continue', unclassified: 'remain-unclassified', policySensitive: 'require-human-review', highImpact: 'require-human-review' }, humanAuthority: { kind: 'human', id: 'risk-owner' } }, spikeResults: [] }],
  'x-negativeExamples': [
    { name: 'agent-authority', data: { authority: { kind: 'agent', id: 'planner' } }, reason: 'The closed authority enum accepts named humans only.' },
    { name: 'invalid-alternative-id', data: { selectedAlternativeId: 'sqlite' }, reason: 'The selected alternative identity must match the ALT-* pattern.' },
    { name: 'weaken-unclassified-policy', data: { riskPolicy: { dispositions: { unclassified: 'continue' } } }, reason: 'P9-21 requires unclassified to remain fail-closed.' },
  ],
};

export class ArchitectureDecisionFinalizationError extends Error {
  constructor(reasonCode, message) { super(message); this.name = 'ArchitectureDecisionFinalizationError'; this.code = `SDLC_ARCHITECTURE_DECISION_FINALIZATION_${reasonCode}`; this.reasonCode = reasonCode; }
}

export class ArchitectureDecisionFinalizationService {
  constructor(records, relationships, mutationPlans) {
    if (!records || typeof records.getHistory !== 'function') fail('RECORDS_FACADE_REQUIRED', 'Architecture finalization requires the generic records history façade.');
    if (!relationships || typeof relationships.listByRecord !== 'function') fail('RELATIONSHIPS_FACADE_REQUIRED', 'Architecture finalization requires the generic relationship history/read façade.');
    if (!mutationPlans || typeof mutationPlans.execute !== 'function') fail('MUTATION_PLANS_REQUIRED', 'Architecture finalization requires the generic mutation-plan façade.');
    this.records = records; this.relationships = relationships; this.mutationPlans = mutationPlans;
  }

  async finalize(input, { namespace } = {}) {
    const normalized = normalizeInput(input, namespace);
    const currentDecision = await this.current(normalized.decisionRef.logicalId, normalized.decisionRef.namespace);
    if (!currentDecision) fail('DECISION_NOT_FOUND', 'The architecture decision does not exist.');
    const history = await this.records.getHistory(normalized.decisionRef.logicalId, normalized.decisionRef.namespace);
    const prior = history.find((entry) => entry.payload?.extensions?.[FINALIZATION]?.requests?.[normalized.sourceIdempotencyKey]);
    const existing = prior?.payload?.extensions?.[FINALIZATION]?.requests?.[normalized.sourceIdempotencyKey];
    const requestDigest = digest({ ...normalized, decisionRef: { namespace: normalized.decisionRef.namespace, logicalId: normalized.decisionRef.logicalId } });
    if (existing && prior) {
      if (existing.requestDigest !== requestDigest || !sameRef(existing.predecessor, normalized.decisionRef)) fail('IDEMPOTENCY_CONFLICT', 'The architecture finalization key was already used for different content.');
      if (prior.version !== existing.predecessor.version + 1) fail('DECISION_STALE', 'The finalized successor is no longer the current decision version.');
      if (!sameRef(ref(currentDecision), ref(prior))) fail('DECISION_STALE', 'A later decision successor exists; re-read before replaying finalization.');
      if (sameRef(ref(prior), normalized.decisionRef)) return result(currentDecision, normalized, existing, true);
      if (!sameRef(ref(currentDecision), ref(prior))) fail('DECISION_STALE', 'A later decision successor exists; re-read before replaying finalization.');
      return Object.freeze({ status: 'unchanged', persisted: true, replayed: true, authoritative: true, decision: { namespace: prior.namespace, logicalId: prior.logicalId, predecessor: existing.predecessor, recordId: prior.recordId, version: prior.version }, selectedAlternativeId: existing.selectedAlternativeId, authority: prior.payload.extensions[FINALIZATION].authority, sourceIdempotencyKey: normalized.sourceIdempotencyKey });
    }
    if (!sameRef(ref(currentDecision), normalized.decisionRef)) fail('DECISION_STALE', 'The decision ref must identify the current proposed version.');
    if (currentDecision.logicalType !== 'decision' || !DECISION_KINDS.has(currentDecision.payload?.kind)) fail('DECISION_INVALID', 'Target must be an architecture or technology decision.');
    if (currentDecision.payload?.status !== 'proposed') fail('DECISION_NOT_PROPOSED', 'Only a proposed decision can be finalized.');
    const proposal = currentDecision.payload?.extensions?.[PROPOSAL];
    if (!proposal || proposal.completeness !== 'complete' || !Array.isArray(proposal.alternatives) || proposal.alternatives.length === 0) fail('PROPOSAL_INCOMPLETE', 'An incomplete or missing P9-57 proposal cannot be finalized.');
    const selected = proposal.alternatives.find((alternative) => alternative.id === normalized.selectedAlternativeId);
    if (!selected || selected.outcome !== 'deferred') fail('ALTERNATIVE_UNSELECTABLE', 'Selection must name an existing deferred proposal alternative.');
    if (!Array.isArray(currentDecision.payload.alternatives) || currentDecision.payload.alternatives.length !== proposal.alternatives.length || currentDecision.payload.alternatives.some((alternative) => { const candidate = proposal.alternatives.find((entry) => entry.id === alternative.id); return !candidate || alternative.summary !== candidate.description || alternative.outcome !== candidate.outcome; })) fail('PROPOSAL_DECISION_MISMATCH', 'Decision alternatives do not match the exact proposal extension.');
    const proposalSources = normalizeRefs(proposal.sourceRefs, 'proposal.sourceRefs', namespace);
    const sourceRecords = await this.currentSources(proposalSources);
    const product = await this.currentExact(normalized.productRef, 'product', 'PRODUCT');
    if (proposal.finalizationAuthority?.kind !== 'human' || proposal.finalizationAuthority.id !== normalized.authority.id) fail('FINALIZATION_AUTHORITY_MISMATCH', 'Finalizing human must match the authority named by the proposal.');
    const productAuthority = product.payload?.productBoundary?.authority;
    if (productAuthority?.kind !== 'human' || productAuthority.id !== normalized.authority.id) fail('PRODUCT_AUTHORITY_MISMATCH', 'Finalizing human must match the current product-boundary authority.');
    const requirements = sourceRecords.filter(({ record }) => record.logicalType === 'requirement');
    const risks = sourceRecords.filter(({ record }) => record.logicalType === 'planning-issue');
    const drivers = sourceRecords.filter(({ record }) => record.logicalType === 'decision' && Array.isArray(record.payload?.extensions?.[DRIVERS]?.drivers));
    if (!requirements.length || !risks.length || !drivers.length) fail('MATERIAL_SOURCES_MISSING', 'Current proposal must retain exact requirement, risk, and driver sources.');
    const productRelationships = await this.relationships.listByRecord(product.logicalId, product.namespace);
    if (requirements.some(({ ref: source }) => !productRelationships.some((edge) => edge.relationshipType === 'decomposes' && edge.category === 'logical' && edge.fromLogicalId === product.logicalId && edge.fromRecordId === normalized.productRef.recordId && edge.toLogicalId === source.logicalId && edge.toRecordId === source.recordId && edge.endpointVersions?.source.status === 'current' && edge.endpointVersions?.target.status === 'current'))) fail('PRODUCT_REQUIREMENT_MISMATCH', 'Every proposal requirement must have a current exact decomposes relationship from this product version.');
    const driverSourceRefs = normalizeRefs(drivers.flatMap(({ record }) => (record.payload.extensions[DRIVERS].drivers ?? []).flatMap((driver) => (driver.sources ?? []).map((source) => source.ref))), 'driver.sourceRefs', namespace);
    if (!driverSourceRefs.length || driverSourceRefs.some((source) => !proposalSources.some((proposalSource) => sameRef(proposalSource, source)))) fail('DRIVER_SOURCES_MISMATCH', 'Every exact current driver source must also be cited by proposal provenance.');
    await this.currentSources(driverSourceRefs);
    const classification = normalizeRiskClassification(normalized.riskClassification, normalized.productRef, risks.map(({ ref: source }) => source), proposalSources);
    const evaluation = evaluateRiskPolicy({ classification, policy: normalized.riskPolicy });
    if (evaluation.disposition === 'remain-unclassified') fail('RISK_UNCLASSIFIED', 'Unclassified risk blocks architecture selection.');
    if (evaluation.disposition === 'require-human-review' && (!normalized.riskAuthority || evaluation.requiredAuthority?.id !== normalized.riskAuthority.id)) fail('RISK_AUTHORITY_MISMATCH', 'Separate human acknowledgment must match the P9-21 risk authority.');
    validateSpikeResults(selected.requiredSpikes ?? [], normalized.spikeResults);
    await this.currentSources(normalizeRefs(normalized.spikeResults.flatMap((entry) => entry.sourceRefs), 'spikeResults.sourceRefs', namespace));

    const predecessor = normalized.decisionRef;
    const payload = structuredClone(currentDecision.payload);
    payload.status = 'accepted';
    payload.alternatives = proposal.alternatives.map((alternative) => ({ id: alternative.id, summary: alternative.description, outcome: alternative.id === selected.id ? 'selected' : alternative.outcome === 'rejected' ? 'rejected' : 'deferred', ...(alternative.rationale ? { rationale: alternative.rationale } : {}) }));
    const request = { predecessor, productRef: normalized.productRef, selectedAlternativeId: selected.id, authority: normalized.authority, ...(evaluation.authorityStatus === 'required' ? { riskAuthority: normalized.riskAuthority } : {}), rationale: normalized.rationale, policy: SELECTION_POLICY, riskPolicy: { id: normalized.riskPolicy.id, version: normalized.riskPolicy.version, digest: normalized.riskPolicy.digest }, sourceRefs: proposalSources, riskClassification: evaluation.classification, riskPolicyDependencyDigest: evaluation.dependencyDigest, spikeResults: normalized.spikeResults, requestDigest };
    payload.extensions = { ...(payload.extensions ?? {}), [FINALIZATION]: { version: 1, ...request, proposalRef: predecessor, requests: { ...(payload.extensions?.[FINALIZATION]?.requests ?? {}), [normalized.sourceIdempotencyKey]: { predecessor, selectedAlternativeId: selected.id, requestDigest } } } };
    const plan = { idempotency: { namespace: predecessor.namespace, sourceAuthority: 'sdlc-architecture-finalization', key: normalized.sourceIdempotencyKey, canonicalPlanFingerprint: requestDigest }, operations: [{ op: 'update-record', ref: 'accepted-decision', namespace: predecessor.namespace, logicalId: predecessor.logicalId, input: { expectedVersion: predecessor.version, payload, changeReason: 'authorized architecture decision finalization' } }] };
    let receipt;
    try { receipt = await this.mutationPlans.execute(plan); } catch (error) { if (error?.code === 'VERSION_CONFLICT') fail('VERSION_CONFLICT', 'Decision changed before finalization; re-read current inputs.'); if (error?.code === 'MUTATION_PLAN_CONFLICT') fail('IDEMPOTENCY_CONFLICT', 'The architecture finalization key was already used for different content.'); throw error; }
    const operation = receipt.operationReceipts.find((entry) => entry.ref === 'accepted-decision');
    return Object.freeze({ status: 'finalized', persisted: true, replayed: false, authoritative: true, decision: { namespace: predecessor.namespace, logicalId: predecessor.logicalId, predecessor, recordId: operation?.resultId, version: predecessor.version + 1 }, selectedAlternativeId: selected.id, authority: normalized.authority, receipt });
  }

  async current(logicalId, namespace) { const history = await this.records.getHistory(logicalId, namespace).catch((error) => { if (error?.code === 'NOT_FOUND') return []; throw error; }); return history.find((entry) => entry.isCurrent) ?? null; }
  async currentExact(expected, logicalType, prefix) { const history = await this.records.getHistory(expected.logicalId, expected.namespace).catch((error) => { if (error?.code === 'NOT_FOUND') return []; throw error; }); const current = history.find((entry) => entry.isCurrent); if (!current || !sameRef(ref(current), expected)) fail(`${prefix}_STALE`, `${prefix.toLowerCase()} ref is missing or not current.`); if (current.logicalType !== logicalType) fail(`${prefix}_TYPE_INVALID`, `${prefix.toLowerCase()} ref must identify ${logicalType}.`); return current; }
  async currentSources(refs) { const result = []; for (const source of refs) { const history = await this.records.getHistory(source.logicalId, source.namespace).catch((error) => { if (error?.code === 'NOT_FOUND') return []; throw error; }); const current = history.find((entry) => entry.isCurrent); if (!current || !sameRef(ref(current), source)) fail('SOURCE_STALE', `Source ${source.logicalId} is missing or not current.`); result.push({ ref: source, record: current }); } return result; }
}

function normalizeInput(input, namespace) {
  const allowed = ['decisionRef', 'productRef', 'sourceIdempotencyKey', 'selectedAlternativeId', 'authority', 'riskAuthority', 'rationale', 'riskClassification', 'riskPolicy', 'spikeResults'];
  if (!isObject(input) || Object.keys(input).some((key) => !allowed.includes(key))) fail('INPUT_INVALID', 'Architecture finalization input is invalid or contains unsupported fields.');
  const decisionRef = exact(input.decisionRef, namespace, 'decisionRef'); const productRef = exact(input.productRef, namespace, 'productRef');
  if (decisionRef.namespace !== productRef.namespace) fail('NAMESPACE_MISMATCH', 'Decision and product refs must share the selected namespace.');
  if (!text(input.sourceIdempotencyKey) || input.sourceIdempotencyKey.length > 256) fail('IDEMPOTENCY_KEY_INVALID', 'sourceIdempotencyKey must contain 1 to 256 characters.');
  if (!/^ALT-[A-Za-z0-9][A-Za-z0-9._-]*$/u.test(input.selectedAlternativeId ?? '')) fail('ALTERNATIVE_ID_INVALID', 'selectedAlternativeId must use ALT-* identity.');
  if (!text(input.rationale) || input.rationale.length > MAX_TEXT) fail('RATIONALE_INVALID', 'A bounded human rationale is required.');
  if (!isObject(input.riskClassification) || !isObject(input.riskPolicy) || !Array.isArray(input.spikeResults) || input.spikeResults.length > 20) fail('RISK_INPUT_INVALID', 'Exact risk classification, policy, and bounded spike results are required.');
  if (!text(input.riskPolicy.id) || !text(input.riskPolicy.version) || !/^sha256:[0-9a-f]{64}$/u.test(input.riskPolicy.digest ?? '')) fail('RISK_POLICY_INVALID', 'Exact P9-21 adopted risk policy identity and digest are required.');
  const riskPolicy = structuredClone(input.riskPolicy);
  if (riskPolicy.dispositions?.lowRisk !== 'continue' || riskPolicy.dispositions?.unclassified !== 'remain-unclassified' || riskPolicy.dispositions?.policySensitive !== 'require-human-review' || riskPolicy.dispositions?.highImpact !== 'require-human-review') fail('RISK_POLICY_INVALID', 'P9-21 fail-closed dispositions cannot be weakened.');
  return { decisionRef, productRef, sourceIdempotencyKey: input.sourceIdempotencyKey.trim(), selectedAlternativeId: input.selectedAlternativeId, authority: humanAuthority(input.authority, 'authority'), riskAuthority: input.riskAuthority === undefined ? undefined : humanAuthority(input.riskAuthority, 'riskAuthority'), rationale: input.rationale.trim(), riskClassification: structuredClone(input.riskClassification), riskPolicy, spikeResults: normalizeSpikeResults(input.spikeResults, namespace) };
}

function humanAuthority(value, field) { if (!isObject(value) || value.kind !== 'human' || !text(value.id)) fail('AUTHORITY_INVALID', `${field} must name a human authority.`); return { kind: 'human', id: value.id.trim() }; }
function normalizeRiskClassification(value, productRef, riskRefs, proposalSources) { const exactProduct = exact(value.productRef, productRef.namespace, 'riskProductRef'); if (!sameRef(exactProduct, productRef) || value.status !== 'classified' || value.authoritative !== false || value.persistent !== false) fail('RISK_CLASSIFICATION_INVALID', 'P9-20 classification must be exact, non-authoritative, and match the product.'); const inputRefs = normalizeRefs(value.inputRefs, 'riskClassification.inputRefs', productRef.namespace); if (!riskRefs.every((risk) => inputRefs.some((refValue) => sameRef(refValue, risk))) || !inputRefs.every((refValue) => proposalSources.some((source) => sameRef(source, refValue)))) fail('RISK_SOURCES_MISMATCH', 'Risk inputs must cite exact proposal risks and no unbound sources.'); return { ...value, productRef: exactProduct, inputRefs, authoritative: false, persistent: false }; }
function normalizeSpikeResults(value, namespace) { return value.map((entry) => { if (!isObject(entry) || !text(entry.spike) || !text(entry.result) || !Array.isArray(entry.sourceRefs) || entry.sourceRefs.length === 0) fail('SPIKE_RESULT_INVALID', 'Each result needs spike text, result, and exact sources.'); return { spike: entry.spike.trim(), result: entry.result.trim(), sourceRefs: normalizeRefs(entry.sourceRefs, 'spikeResult.sourceRefs', namespace) }; }); }
function validateSpikeResults(required, supplied) { const expected = [...new Set(required.map((value) => String(value).trim()))].sort(); const actual = [...new Set(supplied.map((entry) => entry.spike))].sort(); if (expected.length !== actual.length || expected.some((spike, index) => spike !== actual[index])) fail('SPIKE_UNRESOLVED', 'Provide one exact current result for every required selected-alternative spike and no unrelated results.'); }
function normalizeRefs(value, field, namespace) { if (!Array.isArray(value)) fail('REFERENCE_INVALID', `${field} must be an array.`); const refs = value.map((entry) => exact(entry, namespace, field)); if (new Set(refs.map(key)).size !== refs.length) fail('REFERENCE_DUPLICATE', `${field} cannot repeat refs.`); return refs.sort(compare); }
function result(record, normalized, existing, replayed) { return Object.freeze({ status: 'unchanged', persisted: true, replayed, authoritative: true, decision: { namespace: record.namespace, logicalId: record.logicalId, predecessor: existing.predecessor, recordId: record.currentRecordId ?? record.recordId, version: record.currentVersion ?? record.version }, selectedAlternativeId: existing.selectedAlternativeId, authority: existing.authority, sourceIdempotencyKey: normalized.sourceIdempotencyKey }); }
function ref(record) { return { namespace: record.namespace, logicalId: record.logicalId, recordId: record.currentRecordId ?? record.recordId, version: record.currentVersion ?? record.version }; }
function exact(value, namespace, field) { if (!isObject(value) || !text(value.namespace) || !text(value.logicalId) || !text(value.recordId) || !Number.isInteger(value.version) || value.version < 1) fail('REFERENCE_INVALID', `${field} requires exact immutable ref.`); if (namespace && value.namespace !== namespace) fail('NAMESPACE_MISMATCH', `${field} must use the selected namespace.`); return { namespace: value.namespace.trim(), logicalId: value.logicalId.trim(), recordId: value.recordId.trim(), version: value.version }; }
function key(value) { return `${value.namespace}\u0000${value.logicalId}\u0000${value.recordId}\u0000${value.version}`; }
function compare(left, right) { return key(left).localeCompare(key(right)); }
function sameRef(left, right) { return Boolean(left && right) && key(left) === key(right); }
function digest(value) { return `sha256:${createHash('sha256').update(canonical(value), 'utf8').digest('hex')}`; }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([field, child]) => `${JSON.stringify(field)}:${canonical(child)}`).join(',')}}`; }
function text(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function fail(reasonCode, message) { throw new ArchitectureDecisionFinalizationError(reasonCode, message); }