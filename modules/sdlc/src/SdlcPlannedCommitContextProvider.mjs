import { createHash } from 'node:crypto';

export const SDLC_PLANNED_COMMIT_CONTEXT_PROVIDER_ID = 'sdlc.planned-commit';

/** Selects one exact finalized SDLC package; generic Workflow performs redaction and rendering. */
export const sdlcPlannedCommitContextProvider = Object.freeze({
  providerId: SDLC_PLANNED_COMMIT_CONTEXT_PROVIDER_ID,
  version: '1.0.0',
  async compileContext(target, records) {
    const planned = await records.getExact(target.target);
    if (!planned || planned.logicalType !== 'planned-commit' || !object(planned.payload)) return result('unverifiable', target);
    const plan = planned.payload;
    if (!ref(plan.executionPackage) || !ref(plan.executionPolicy) || !ref(plan.parentWorkItem) || !object(plan.readinessInputs)) return result('unverifiable', target);
    const packageRecord = await records.getExact(plan.executionPackage); const policyRecord = await records.getExact(plan.executionPolicy);
    if (!packageRecord || !policyRecord || packageRecord.logicalType !== 'execution-package' || policyRecord.logicalType !== 'execution-policy-profile' || !object(packageRecord.payload) || !object(policyRecord.payload)) return result('unverifiable', target);
    const pack = packageRecord.payload; const policy = policyRecord.payload;
    if (!sameRef(pack.plannedCommit, target.target) || !sameRef(pack.policy, plan.executionPolicy) || !ref(pack.designBrief) || !Array.isArray(pack.instructions) || !pack.instructions.every(nonEmpty) || !Array.isArray(pack.validationCheckpoints) || !pack.validationCheckpoints.every(ref) || !nonEmpty(pack.stopContract) || !digest(pack.inputDigest)) return result('stale', target, plan.executionPackage, plan.executionPolicy);
    const inputs = unique([target.target, plan.parentWorkItem, plan.repository, plan.baseSnapshot, plan.executionPolicy, plan.executionPackage, pack.designBrief, ...pack.validationCheckpoints, ...(plan.readinessInputs.decisions ?? []), ...(plan.readinessInputs.clarifications ?? []), ...(plan.readinessInputs.contexts ?? [])]);
    if (!inputs.every(ref)) return result('unverifiable', target, plan.executionPackage, plan.executionPolicy);
    const resolved = await Promise.all(inputs.map((entry) => records.getExact(entry)));
    if (resolved.some((entry) => !entry)) return result('unverifiable', target, plan.executionPackage, plan.executionPolicy);
    const maxTokens = policy.budgets?.maxTokens;
    if (!Number.isInteger(maxTokens) || maxTokens <= 0) return result('unverifiable', target, plan.executionPackage, plan.executionPolicy);
    const inference = normalizeInference(pack.inferenceProvenance);
    if (!inference) return result('unverifiable', target, plan.executionPackage, plan.executionPolicy);
    const sections = [
      section('stop-contract', 10, true, pack.stopContract, [plan.executionPackage]),
      section('task', 20, true, planned.title ?? target.target.logicalId, [target.target, plan.parentWorkItem]),
      section('instructions', 30, true, pack.instructions.join('\n'), [plan.executionPackage, ...(plan.readinessInputs.contexts ?? [])]),
      section('validation', 40, true, pack.validationCheckpoints.map((entry) => `${entry.logicalId}@${entry.recordId}`).join('\n'), pack.validationCheckpoints),
      section('attempt-budget', 50, true, `max-tokens=${maxTokens}`, [plan.executionPolicy]),
    ];
    return Object.freeze({ status: 'compiled', target, packageRef: freeze(plan.executionPackage), policyRef: freeze(plan.executionPolicy), inputRefs: freezeArray(inputs), inputDigest: pack.inputDigest, selectionWatermark: hash(resolved.map((entry) => ({ ref: entry.ref, logicalType: entry.logicalType, title: entry.title, payload: entry.payload }))), compiler: Object.freeze({ id: 'sdlc-finalized-package-selector', version: '1.0.0' }), sections: freezeArray(sections), omissions: Object.freeze([]), inference: freezeArray(inference) });
  },
});

function result(status, target, packageRef = target.target, policyRef = target.target) { return Object.freeze({ status, target, packageRef: freeze(packageRef), policyRef: freeze(policyRef), inputRefs: Object.freeze([]), inputDigest: `sha256:${'0'.repeat(64)}`, selectionWatermark: 'unavailable', compiler: Object.freeze({ id: 'sdlc-finalized-package-selector', version: '1.0.0' }), sections: Object.freeze([]), omissions: Object.freeze([{ sectionId: 'finalized-package', reasonCode: status === 'stale' ? 'PACKAGE_IDENTITY_STALE' : 'EXACT_INPUT_UNRESOLVABLE' }]), inference: Object.freeze([]) }); }
function section(sectionId, order, required, content, sourceRefs) { return Object.freeze({ sectionId, order, required, content, sourceRefs: freezeArray(sourceRefs) }); }
function object(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function ref(value) { return object(value) && nonEmpty(value.namespace) && nonEmpty(value.logicalId) && nonEmpty(value.recordId) && Number.isInteger(value.version) && value.version > 0; }
function sameRef(left, right) { return ref(left) && ref(right) && key(left) === key(right); }
function key(value) { return `${value.namespace}\u0000${value.logicalId}\u0000${value.recordId}\u0000${value.version}`; }
function unique(values) { return values.filter(ref).sort((left, right) => key(left).localeCompare(key(right))).filter((value, index, all) => index === 0 || key(value) !== key(all[index - 1])); }
function freeze(value) { return Object.freeze({ ...value }); }
function freezeArray(value) { return Object.freeze([...value]); }
function digest(value) { return typeof value === 'string' && /^sha256:[0-9a-f]{64}$/.test(value); }
function hash(value) { return `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`; }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([name, item]) => `${JSON.stringify(name)}:${canonical(item)}`).join(',')}}`; }
function normalizeInference(value) { if (!Array.isArray(value)) return null; const normalized = value.map((entry) => object(entry) && nonEmpty(entry.producer) && nonEmpty(entry.version) && digest(entry.inputDigest) && nonEmpty(entry.uncertainty) && nonEmpty(entry.disposition) ? Object.freeze({ producer: entry.producer, profileVersion: entry.version, inputDigest: entry.inputDigest, uncertainty: entry.uncertainty, disposition: entry.disposition }) : null); return normalized.every(Boolean) ? normalized.sort((left, right) => `${left.producer}:${left.profileVersion}:${left.inputDigest}`.localeCompare(`${right.producer}:${right.profileVersion}:${right.inputDigest}`)) : null; }