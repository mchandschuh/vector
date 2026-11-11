import { createHash } from 'node:crypto';
import { normalizeFinalizationInput, TestCaseProposalError } from './TestCaseProposalContract.mjs';

const TYPE = 'test-case';
const EXTENSION = 'sdlc.test-case-strategy';

export class TestCaseFinalizationService {
  constructor(records, mutationPlans) { if (!records?.getHistory || !mutationPlans?.execute) throw new TestCaseProposalError('SERVICES_REQUIRED', 'Test-case finalization requires records and mutation plans.'); this.records = records; this.mutationPlans = mutationPlans; }

  async finalize(input, { namespace } = {}) {
    const normalized = normalizeFinalizationInput(input, namespace);
    if (!['human', 'policy'].includes(normalized.authority.kind)) throw new TestCaseProposalError('AUTHORITY_REQUIRED', 'Only human or policy authority can finalize a test case.');
    const current = await this.exact(normalized.testCaseRef);
    if (!current || current.logicalType !== TYPE) throw new TestCaseProposalError('TEST_CASE_INVALID', 'The exact ref must resolve to a test-case.');
    const latest = await this.current(current.logicalId, current.namespace);
    if (!latest || !same(ref(latest), normalized.testCaseRef)) throw new TestCaseProposalError('TEST_CASE_STALE', 'The test-case ref must identify the current version.');
    for (const source of normalized.sourceRefs) await this.validateSource(source);
    for (const source of normalized.proposal.sourceRefs) if (!normalized.sourceRefs.some((value) => same(value, source))) throw new TestCaseProposalError('SOURCE_NOT_DECLARED', 'Every proposal source must be included in finalization source refs.');
    const prior = current.payload?.extensions?.[EXTENSION];
    const requestDigest = digest({ testCaseRef: normalized.testCaseRef, sourceRefs: normalized.sourceRefs, authority: normalized.authority, proposal: normalized.proposal });
    if (prior?.sourceIdempotencyKey === normalized.sourceIdempotencyKey) { if (prior.requestDigest !== requestDigest) throw new TestCaseProposalError('IDEMPOTENCY_CONFLICT', 'The finalization key was already used for different content.'); return Object.freeze({ status: 'unchanged', persisted: true, replayed: true, authoritative: true, finalized: true, testCase: ref(current) }); }
    const persistedSteps = normalized.proposal.steps.map(({ id, action, expected }) => ({ id, action, expected }));
    const verificationIntent = normalized.proposal.verificationIntent ?? normalized.proposal.steps.find((step) => step.verificationIntent)?.verificationIntent;
    const payload = { ...structuredClone(current.payload), kind: normalized.proposal.kind, status: 'active', steps: persistedSteps, ...(normalized.proposal.targetScope ? { targetScope: normalized.proposal.targetScope } : {}), ...(normalized.proposal.automation ? { automation: normalized.proposal.automation } : {}), extensions: { ...(structuredClone(current.payload?.extensions ?? {})), [EXTENSION]: { sourceIdempotencyKey: normalized.sourceIdempotencyKey, requestDigest, sourceRefs: normalized.sourceRefs, proposalFingerprint: digest(normalized.proposal), authority: normalized.authority, ...(verificationIntent ? { verificationIntent } : {}), finalized: true, executionEvidence: false } } };
    const receipt = await this.mutationPlans.execute({ idempotency: { namespace: normalized.testCaseRef.namespace, sourceAuthority: 'sdlc-test-case-finalization', key: normalized.sourceIdempotencyKey, canonicalPlanFingerprint: requestDigest }, operations: [{ op: 'update-record', ref: 'test-case-successor', namespace: normalized.testCaseRef.namespace, logicalId: normalized.testCaseRef.logicalId, input: { expectedVersion: normalized.testCaseRef.version, payload, changeReason: 'authorized test-case finalization' } }] });
    return Object.freeze({ status: 'finalized', persisted: true, replayed: false, authoritative: true, finalized: true, executionEvidence: false, testCase: { ...normalized.testCaseRef, version: normalized.testCaseRef.version + 1 }, receipt });
  }

  async validateSource(source) { const record = await this.exact(source); if (!record) throw new TestCaseProposalError('SOURCE_UNRESOLVABLE', 'A finalization source ref cannot be resolved.'); if (!['requirement', 'test-case', 'design-spec', 'planning-issue', 'decision'].includes(record.logicalType)) throw new TestCaseProposalError('SOURCE_TYPE_INVALID', 'Source ref must resolve to an approved test-strategy source type.'); return record; }
  async exact(value) { const history = await this.records.getHistory(value.logicalId, value.namespace); return history.find((row) => same(ref(row), value)) ?? null; }
  async current(logicalId, namespace) { const history = await this.records.getHistory(logicalId, namespace); return history.find((row) => row.isCurrent) ?? null; }
}
function ref(record) { return { namespace: record.namespace, logicalId: record.logicalId, recordId: record.currentRecordId ?? record.recordId, version: record.currentVersion ?? record.version }; }
function same(left, right) { return left?.namespace === right?.namespace && left?.logicalId === right?.logicalId && left?.recordId === right?.recordId && left?.version === right?.version; }
function digest(value) { return `sha256:${createHash('sha256').update(canonical(value), 'utf8').digest('hex')}`; }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([name, child]) => `${JSON.stringify(name)}:${canonical(child)}`).join(',')}}`; }