import { createHash } from 'node:crypto';
import { getRepositoryBoundPlanningExtension, SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_ID, SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_VERSION, validInput } from './RepositoryBoundPlanningWorkflowTargetProvider.mjs';
import { compactReferenceIndex, qualifiedRefsForContext } from './QualifiedRecordVersionRef.mjs';

export const sdlcRepositoryBoundPlanningWorkflowContextProvider = Object.freeze({
  providerId: SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_ID,
  version: SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_VERSION,
  async compileContext(target, records) {
    const work = await records.getExact(target.target);
    const input = getRepositoryBoundPlanningExtension(work?.payload);
    if (!work || work.logicalType !== 'work-item' || !validInput(input) || input.requirements.length > 20) return result('unverifiable', target);
    const refs = qualifiedRefsForContext({ target: target.target, product: input.product, repository: input.repository, requirements: input.requirements, planningIssues: input.requirementsReady.citations.planningIssues });
    const designSpecRefs = input.designSpecRefs ?? [];
    const obligationRefs = input.obligationRefs ?? [];
    const selectedRefs = [...designSpecRefs, ...obligationRefs];
    if (selectedRefs.length > 30) return result('unverifiable', target);
    refs.push(...selectedRefs);
    const resolved = await Promise.all(refs.map((ref) => records.getExact(ref)));
    if (resolved.some((record) => !record)) return result('unverifiable', target);
    const requirements = input.requirements.map((ref) => resolved.find((record) => sameRef(record?.ref, ref)));
    if (requirements.some((record) => !record || record.logicalType !== 'requirement')) return result('unverifiable', target);
    const sourceMaterial = requirements.map((record) => projectRequirementSource(record));
    const designSpecs = designSpecRefs.map((ref) => resolved.find((record) => sameRef(record?.ref, ref)));
    const obligations = obligationRefs.map((ref) => resolved.find((record) => sameRef(record?.ref, ref)));
    if (designSpecs.some((record) => !record || record.logicalType !== 'design-spec') || obligations.some((record) => !record || record.logicalType !== 'planning-issue')) return result('unverifiable', target);
    const designSourceMaterial = designSpecs.map(projectDesignSource);
    const obligationSourceMaterial = obligations.map(projectObligationSource);
    return Object.freeze({
      status: 'compiled', target, packageRef: target.target, policyRef: input.product,
      inputRefs: Object.freeze(refs), inputDigest: digest({ target: target.target, refs, sourceMaterial, designSourceMaterial, obligationSourceMaterial }),
      selectionWatermark: digest(resolved.map((record) => ({ ref: record.ref, logicalType: record.logicalType }))),
      compiler: Object.freeze({ id: 'sdlc-repository-bound-planning-context', version: SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_VERSION }),
      referenceIndex: compactReferenceIndex({
        commonNamespace: target.target.namespace,
        records: [
          { recordType: 'work-item', refs: [target.target] },
          { recordType: 'product', refs: [input.product] },
          { recordType: 'repository', refs: [input.repository] },
          { recordType: 'requirement', refs: input.requirements },
          { recordType: 'planning-issue', refs: [...input.requirementsReady.citations.planningIssues, ...obligationRefs] },
          ...(designSpecRefs.length ? [{ recordType: 'design-spec', refs: designSpecRefs }] : []),
        ],
        allowedAffectedRefs: input.requirements,
      }),
      sections: Object.freeze([
        section('role', 10, true, 'Propose bounded requirement-discovery material only; deterministic services and humans own finalization.', [target.target]),
        section('reference-format', 15, true, JSON.stringify({ commonNamespace: target.target.namespace, shape: '{ namespace, logicalId, recordId, version }', instruction: 'Copy affectedRefs exactly from allowedAffectedRefs; do not use labels or omit version.' }), [target.target]),
        section('product', 20, true, JSON.stringify({ productRef: input.product, repositoryRef: input.repository, branch: input.branch }), [input.product, input.repository]),
        section('requirements', 30, true, JSON.stringify(input.requirements), input.requirements),
        section('source-material', 35, true, JSON.stringify(sourceMaterial), input.requirements),
        section('planning-issues', 40, false, JSON.stringify(input.requirementsReady.citations.planningIssues), input.requirementsReady.citations.planningIssues),
        ...(designSourceMaterial.length ? [section('design-source-material', 45, true, JSON.stringify(designSourceMaterial), designSpecRefs)] : []),
        ...(obligationSourceMaterial.length ? [section('obligation-source-material', 47, true, JSON.stringify(obligationSourceMaterial), obligationRefs)] : []),
        section('allowed-affected-refs', 50, true, JSON.stringify(input.requirements), input.requirements),
      ]), omissions: Object.freeze([]), inference: Object.freeze([]),
    });
  },
});

function result(status, target) { return Object.freeze({ status, target, packageRef: target.target, policyRef: target.target, inputRefs: Object.freeze([]), inputDigest: digest({ status, target: target.target }), selectionWatermark: 'unavailable', compiler: Object.freeze({ id: 'sdlc-repository-bound-planning-context', version: SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_VERSION }), sections: Object.freeze([]), omissions: Object.freeze([{ sectionId: 'repository-bound-planning-context', reasonCode: 'EXACT_INPUT_UNRESOLVABLE' }]), inference: Object.freeze([]) }); }
function section(sectionId, order, required, content, sourceRefs) { return Object.freeze({ sectionId, order, required, content, sourceRefs: Object.freeze(sourceRefs) }); }
function projectRequirementSource(record) {
  const payload = record.payload ?? {};
  return Object.freeze({
    ref: Object.freeze({ ...record.ref }),
    logicalType: 'requirement',
    ...(boundedText(record.title, 4000) ? { title: boundedText(record.title, 4000) } : {}),
    ...(boundedText(payload.kind, 100) ? { kind: boundedText(payload.kind, 100) } : {}),
    ...(boundedText(payload.status, 100) ? { status: boundedText(payload.status, 100) } : {}),
    acceptanceCriteria: Object.freeze(statements(payload.acceptanceCriteria)),
    invariants: Object.freeze(statements(payload.invariants)),
  });
}
function projectDesignSource(record) {
  const payload = record.payload ?? {};
  return Object.freeze({
    ref: Object.freeze({ ...record.ref }),
    logicalType: 'design-spec',
    ...(boundedText(record.title, 4000) ? { title: boundedText(record.title, 4000) } : {}),
    lifecycle: boundedText(payload.lifecycle, 80),
    designScope: projectDesignScope(payload.designScope),
    obligations: Object.freeze(Array.isArray(payload.obligations) ? payload.obligations.slice(0, 20).flatMap(projectNestedObligation) : []),
  });
}
function projectNestedObligation(value) {
  if (!value || typeof value !== 'object' || !boundedText(value.id, 200) || !boundedText(value.statement, 2000)) return [];
  return [Object.freeze({ id: boundedText(value.id, 200), ...(boundedText(value.kind, 80) ? { kind: boundedText(value.kind, 80) } : {}), ...(boundedText(value.topic, 100) ? { topic: boundedText(value.topic, 100) } : {}), statement: boundedText(value.statement, 2000), ...(boundedText(value.designConstraint, 2000) ? { designConstraint: boundedText(value.designConstraint, 2000) } : {}), ...(boundedText(value.verificationDisposition, 1000) ? { verificationDisposition: boundedText(value.verificationDisposition, 1000) } : {}) })];
}
function projectDesignScope(value) { return value && typeof value === 'object' && boundedText(value.key, 200) && boundedText(value.statement, 2000) ? { key: boundedText(value.key, 200), statement: boundedText(value.statement, 2000) } : undefined; }
function projectObligationSource(record) {
  const payload = record.payload ?? {};
  return Object.freeze({
    ref: Object.freeze({ ...record.ref }),
    logicalType: 'planning-issue',
    ...(boundedText(record.title, 4000) ? { title: boundedText(record.title, 4000) } : {}),
    ...(boundedText(payload.kind, 80) ? { kind: boundedText(payload.kind, 80) } : {}),
    ...(boundedText(payload.state, 80) ? { state: boundedText(payload.state, 80) } : {}),
    ...(boundedText(payload.materiality, 80) ? { materiality: boundedText(payload.materiality, 80) } : {}),
    ...(boundedText(payload.statement, 2000) ? { statement: boundedText(payload.statement, 2000) } : {}),
  });
}
function statements(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 20).flatMap((item) => {
    if (!item || typeof item !== 'object' || !boundedText(item.id, 200) || !boundedText(item.statement, 2000)) return [];
    return [Object.freeze({ id: boundedText(item.id, 200), statement: boundedText(item.statement, 2000), ...(boundedText(item.status, 80) ? { status: boundedText(item.status, 80) } : {}) })];
  });
}
function boundedText(value, max) { const text = typeof value === 'string' ? value.trim() : ''; return text.slice(0, max); }
function sameRef(left, right) { return Boolean(left && right) && left.namespace === right.namespace && left.logicalId === right.logicalId && left.recordId === right.recordId && left.version === right.version; }
function digest(value) { return `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`; }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([name, item]) => `${JSON.stringify(name)}:${canonical(item)}`).join(',')}}`; }