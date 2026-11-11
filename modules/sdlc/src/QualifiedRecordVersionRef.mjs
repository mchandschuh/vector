/**
 * Exact immutable Vector record-version references used by SDLC agent tools.
 * The object shape is intentionally identical to the generic core reference contract.
 */
export const qualifiedRecordVersionRefSchema = Object.freeze({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'SDLC qualified record-version reference',
  description: 'Exact immutable Vector record version identified by namespace, logical identity, record identity, and positive version.',
  type: 'object',
  additionalProperties: false,
  required: ['namespace', 'logicalId', 'recordId', 'version'],
  properties: {
    namespace: { type: 'string', minLength: 1, description: 'Namespace containing the referenced record version.', examples: ['p9live_example'] },
    logicalId: { type: 'string', minLength: 1, description: 'Stable logical identity of the referenced record.', examples: ['requirement'] },
    recordId: { type: 'string', minLength: 1, description: 'Exact immutable identifier of the referenced record version.', examples: ['rec_requirement_v1'] },
    version: { type: 'integer', minimum: 1, description: 'Positive exact version number associated with recordId.', examples: [1] },
  },
});

export function cloneQualifiedRecordVersionRef(ref) {
  assertQualifiedRecordVersionRef(ref);
  return Object.freeze({ namespace: ref.namespace, logicalId: ref.logicalId, recordId: ref.recordId, version: ref.version });
}

export function sameQualifiedRecordVersionRef(left, right) {
  return Boolean(left && right)
    && left.namespace === right.namespace
    && left.logicalId === right.logicalId
    && left.recordId === right.recordId
    && left.version === right.version;
}

export function assertQualifiedRecordVersionRef(ref, name = 'record reference') {
  if (!ref || typeof ref !== 'object' || Array.isArray(ref)
    || typeof ref.namespace !== 'string' || !ref.namespace.trim()
    || typeof ref.logicalId !== 'string' || !ref.logicalId.trim()
    || typeof ref.recordId !== 'string' || !ref.recordId.trim()
    || !Number.isInteger(ref.version) || ref.version < 1) {
    throw new TypeError(`SDLC_${name.toUpperCase().replaceAll(' ', '_')}_INVALID`);
  }
}

export function qualifiedRefsForContext({ target, product, repository, requirements, planningIssues }) {
  return [target, product, repository, ...requirements, ...planningIssues].map((ref) => cloneQualifiedRecordVersionRef(ref));
}

export function compactReferenceIndex({ commonNamespace, records, allowedAffectedRefs }) {
  return Object.freeze({
    commonNamespace,
    referenceShape: '{ namespace, logicalId, recordId, version }',
    records: Object.freeze(records.map((entry) => Object.freeze({
      recordType: entry.recordType,
      refs: Object.freeze(entry.refs.map(cloneQualifiedRecordVersionRef)),
    }))),
    allowedAffectedRefs: Object.freeze(allowedAffectedRefs.map(cloneQualifiedRecordVersionRef)),
  });
}
