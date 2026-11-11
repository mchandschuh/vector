import { createHash } from 'node:crypto';

export const SDLC_PLANNED_COMMIT_READINESS_PROVIDER_ID = 'sdlc.planned-commit';

/**
 * Pure SDLC semantic readiness evaluator. Its dependency index is an advisory
 * process-local invalidation aid only; P6-05 owns durable dirty/readiness projection.
 */
export function createSdlcPlannedCommitReadinessProvider() {
  const dependencies = new Map();
  const staleTargets = new Set();
  return Object.freeze({
    providerId: SDLC_PLANNED_COMMIT_READINESS_PROVIDER_ID,
    version: '1.0.0',
    async evaluateReadiness(target, records) {
      const planned = await records.getExact(target.target);
      const unresolved = [];
      if (!planned || planned.logicalType !== 'planned-commit' || !isObject(planned.payload)) return decision(target, 'unverifiable', [], [{ code: 'TARGET_UNRESOLVABLE', refs: [target.target] }]);
      const payload = planned.payload;
      const readinessInputs = payload.readinessInputs;
      if (!isObject(readinessInputs) || !Array.isArray(readinessInputs.decisions) || !Array.isArray(readinessInputs.clarifications) || !Array.isArray(readinessInputs.contexts)) return decision(target, 'unverifiable', [], [{ code: 'PLANNED_INPUT_INVALID', refs: [target.target] }]);
      const sourceRefs = exactRefs([payload.parentWorkItem, ...(payload.acceptanceCriteria ?? []).map((entry) => entry?.requirement), ...(payload.plannedTests ?? []).map((entry) => entry?.test), ...(payload.predecessors ?? []), payload.repository, payload.baseSnapshot, payload.executionPolicy, payload.executionPackage, ...readinessInputs.decisions, ...readinessInputs.clarifications, ...readinessInputs.contexts]);
      if (sourceRefs.length !== 5 + (payload.acceptanceCriteria?.length ?? 0) + (payload.plannedTests?.length ?? 0) + (payload.predecessors?.length ?? 0) + readinessInputs.decisions.length + readinessInputs.clarifications.length + readinessInputs.contexts.length) return decision(target, 'unverifiable', [], [{ code: 'PLANNED_INPUT_INVALID', refs: [target.target] }]);
      const sourceRecords = await Promise.all(sourceRefs.map((ref) => records.getExact(ref)));
      sourceRecords.forEach((record, index) => { if (!record) unresolved.push(sourceRefs[index]); });
      if (unresolved.length) return decision(target, 'unverifiable', sourceRefs, [{ code: 'EXACT_INPUT_UNRESOLVABLE', refs: sortRefs(unresolved) }]);
      const byRef = new Map(sourceRecords.map((record) => [key(record.ref), record]));
      const policyRecord = byRef.get(key(payload.executionPolicy));
      const packageRecord = byRef.get(key(payload.executionPackage));
      if (policyRecord?.logicalType !== 'execution-policy-profile' || packageRecord?.logicalType !== 'execution-package' || !isObject(policyRecord.payload) || !isObject(packageRecord.payload)) return decision(target, 'unverifiable', sourceRefs, [{ code: 'POLICY_OR_PACKAGE_INVALID', refs: sortRefs([payload.executionPolicy, payload.executionPackage]) }]);
      const policy = policyRecord.payload;
      const pack = packageRecord.payload;
      const packageRefs = exactRefs([pack.plannedCommit, pack.designBrief, pack.policy, ...(pack.validationCheckpoints ?? [])]);
      const packageRecords = await Promise.all(packageRefs.map((ref) => records.getExact(ref)));
      packageRecords.forEach((record, index) => { if (!record) unresolved.push(packageRefs[index]); });
      const allRefs = uniqueRefs([target.target, ...sourceRefs, ...packageRefs]);
      if (unresolved.length) return decision(target, 'unverifiable', allRefs, [{ code: 'EXACT_INPUT_UNRESOLVABLE', refs: sortRefs(unresolved) }], policyRecord);
      if (staleTargets.has(key(target.target))) return decision(target, 'stale', allRefs, [{ code: 'CITED_INPUT_CHANGED', refs: sourceRefs }], policyRecord);
      const hardReasons = [];
      if (payload.status !== 'planned') hardReasons.push({ code: 'PLANNED_COMMIT_NOT_PLANNED', refs: [target.target] });
      if (!sameRef(pack.plannedCommit, target.target) || !sameRef(pack.policy, payload.executionPolicy)) hardReasons.push({ code: 'PACKAGE_PROVENANCE_MISMATCH', refs: sortRefs([target.target, payload.executionPolicy, pack.plannedCommit, pack.policy]) });
      const design = packageRecords.find((record) => sameRef(record.ref, pack.designBrief));
      if (design?.logicalType !== 'design-brief' || !isObject(design.payload) || !sameRef(design.payload.plannedCommit, target.target) || !sameRef(design.payload.repository, payload.repository) || !sameRef(design.payload.baseSnapshot, payload.baseSnapshot)) hardReasons.push({ code: 'DESIGN_BRIEF_PROVENANCE_MISMATCH', refs: sortRefs([target.target, payload.repository, payload.baseSnapshot, pack.designBrief]) });
      const required = Array.isArray(policy.requiredArtifacts) ? policy.requiredArtifacts : [];
      for (const artifact of required.sort()) if (!artifactPresent(artifact, { payload, pack, design })) hardReasons.push({ code: `REQUIRED_ARTIFACT_MISSING:${artifact}`, refs: [target.target] });
      if (hardReasons.length) return decision(target, 'blocked', allRefs, hardReasons, policyRecord);
      dependencies.set(key(target.target), allRefs.map(key));
      const inference = normalizeInference(pack.inferenceProvenance);
      const threshold = typeof policy.minimumConfidence === 'number' ? policy.minimumConfidence : 0;
      const confidence = inference.length ? Math.min(...inference.map((entry) => entry.confidence)) : 1;
      if (confidence < threshold) return decision(target, 'needs-more-design', allRefs, [{ code: 'INFERENCE_CONFIDENCE_BELOW_POLICY', refs: [pack.plannedCommit] }], policyRecord, inference);
      if (policy.approvalMode === 'human-approval-required') return decision(target, 'needs-human-approval', allRefs, [{ code: 'HUMAN_APPROVAL_REQUIRED', refs: [payload.executionPolicy] }], policyRecord, inference);
      return decision(target, 'auto-dispatch', allRefs, [], policyRecord, inference);
    },
    async findDirtyTargets(notification) {
      const changed = new Set(notification.changedRefs.map(key));
      const targets = [...dependencies.entries()].filter(([, refs]) => refs.some((ref) => changed.has(ref))).map(([target]) => parseKey(target));
      for (const target of targets) staleTargets.add(key(target));
      return sortRefs(targets);
    },
  });
}

export const sdlcPlannedCommitReadinessProvider = createSdlcPlannedCommitReadinessProvider();

function decision(target, outcome, refs, reasons, policyRecord = undefined, inference = undefined) {
  const inputs = uniqueRefs(refs);
  const policy = isObject(policyRecord?.payload) ? policyRecord.payload : {};
  return Object.freeze({ target, outcome, inputDigest: digest({ target: target.target, inputs, policy: policyRecord?.ref ?? {} }), policy: { id: String(policy.policyId ?? 'unverifiable'), version: String(policyRecord?.ref?.version ?? 'unverifiable') }, evaluator: { id: String(policy.evaluator?.id ?? 'sdlc-readiness'), version: String(policy.evaluator?.version ?? '1') }, reasons: Object.freeze(reasons.map((reason) => Object.freeze({ code: reason.code, refs: Object.freeze(sortRefs(reason.refs)) }))), ...(inference ? { inference: Object.freeze(inference) } : {}), schedulingHint: Object.freeze({ priority: 0, tieBreaker: `${target.target.namespace}:${target.target.logicalId}:${target.target.recordId}:${target.target.version}` }) });
}
function artifactPresent(artifact, values) { return artifact === 'design-brief' ? Boolean(values.design) : artifact === 'execution-package' ? Boolean(values.pack) : artifact === 'acceptance-criteria' ? values.payload.acceptanceCriteria.length > 0 : artifact === 'planned-tests' ? values.payload.plannedTests.length > 0 : false; }
function normalizeInference(value) { if (!Array.isArray(value)) return []; return value.map((entry) => isObject(entry) && typeof entry.producer === 'string' && typeof entry.version === 'string' && typeof entry.inputDigest === 'string' && typeof entry.disposition === 'string' && typeof entry.uncertainty === 'string' && typeof entry.confidence === 'number' ? Object.freeze({ producer: entry.producer, profileVersion: entry.version, inputDigest: entry.inputDigest, uncertainty: entry.uncertainty, disposition: entry.disposition, confidence: entry.confidence }) : null).filter(Boolean).sort((a, b) => `${a.producer}:${a.profileVersion}:${a.inputDigest}`.localeCompare(`${b.producer}:${b.profileVersion}:${b.inputDigest}`)); }
function exactRefs(values) { return values.every(validRef) ? values : []; }
function validRef(value) { return isObject(value) && typeof value.namespace === 'string' && value.namespace && typeof value.logicalId === 'string' && value.logicalId && typeof value.recordId === 'string' && value.recordId && Number.isInteger(value.version) && value.version > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function sameRef(left, right) { return validRef(left) && validRef(right) && key(left) === key(right); }
function key(ref) { return `${ref.namespace}\u0000${ref.logicalId}\u0000${ref.recordId}\u0000${ref.version}`; }
function parseKey(value) { const [namespace, logicalId, recordId, version] = value.split('\u0000'); return Object.freeze({ namespace, logicalId, recordId, version: Number(version) }); }
function sortRefs(refs) { return [...refs].sort((left, right) => key(left).localeCompare(key(right))); }
function uniqueRefs(refs) { return sortRefs(refs).filter((ref, index, all) => index === 0 || key(ref) !== key(all[index - 1])); }
function digest(value) { return `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`; }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([name, item]) => `${JSON.stringify(name)}:${canonical(item)}`).join(',')}}`; }