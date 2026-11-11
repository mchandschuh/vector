import { createHash } from 'node:crypto';

const EXTENSION = 'sdlc.product-boundary-lifecycle';

export class ProductBoundaryLifecycleError extends Error {
  constructor(reasonCode, message) {
    super(message);
    this.name = 'ProductBoundaryLifecycleError';
    this.code = `SDLC_PRODUCT_BOUNDARY_${reasonCode}`;
    this.reasonCode = reasonCode;
  }
}

export class ProductBoundaryLifecycleService {
  constructor(records) {
    this.records = records;
  }

  async update(input, { namespace, dryRun = false } = {}) {
    validateInput(input, namespace);
    const current = await this.records.get(input.logicalId, namespace);
    if (current.logicalType !== 'product') throw new ProductBoundaryLifecycleError('TYPE_INVALID', 'Product boundary lifecycle requires an exact product record.');
    if (!current.payload?.productBoundary) throw new ProductBoundaryLifecycleError('BOUNDARY_MISSING', 'The current product has no product boundary to succeed.');
    const sourceRefs = input.sourceRefs ?? current.payload.extensions?.[EXTENSION]?.sourceRefs ?? [];
    const canonical = canonicalJson({ logicalId: input.logicalId, expectedVersion: input.expectedVersion, productBoundary: input.productBoundary, authority: input.authority, sourceRefs });
    const digest = `sha256:${sha256(canonical)}`;
    const prior = current.payload.extensions?.[EXTENSION];
    if (prior?.sourceIdempotencyKey === input.sourceIdempotencyKey) {
      if (prior.boundaryDigest !== digest) throw new ProductBoundaryLifecycleError('IDEMPOTENCY_CONFLICT', 'The source idempotency key was already used for different boundary content.');
      return Object.freeze({ status: 'unchanged', persisted: true, boundaryDigest: digest, record: ref(current) });
    }
    if (input.expectedVersion !== current.currentVersion && input.expectedVersion !== current.version) throw new ProductBoundaryLifecycleError('VERSION_CONFLICT', 'The product boundary version is stale.');
    const payload = {
      ...structuredClone(current.payload),
      productBoundary: structuredClone(input.productBoundary),
      extensions: {
        ...structuredClone(current.payload.extensions ?? {}),
        [EXTENSION]: {
          predecessor: ref(current),
          sourceIdempotencyKey: input.sourceIdempotencyKey,
          sourceRefs: structuredClone(sourceRefs),
          boundaryDigest: digest,
          authority: structuredClone(input.authority),
        },
      },
    };
    if (dryRun) return Object.freeze({ status: 'planned', persisted: false, boundaryDigest: digest, predecessor: ref(current), payload });
    let updated;
    try {
      updated = await this.records.update(input.logicalId, { expectedVersion: input.expectedVersion, payload, changeReason: 'product boundary successor' }, namespace);
    } catch (error) {
      if (error?.code === 'VERSION_CONFLICT') throw new ProductBoundaryLifecycleError('VERSION_CONFLICT', 'The product boundary version is stale.');
      throw error;
    }
    return Object.freeze({ status: 'created', persisted: true, boundaryDigest: digest, predecessor: ref(current), record: { namespace, logicalId: input.logicalId, recordId: updated.recordId, version: updated.version } });
  }
}

function validateInput(input, namespace) {
  if (!input || typeof input !== 'object' || !nonEmpty(namespace) || !nonEmpty(input.logicalId) || !Number.isInteger(input.expectedVersion) || input.expectedVersion < 1 || !nonEmpty(input.sourceIdempotencyKey) || !isObject(input.productBoundary) || !isObject(input.authority)) throw new ProductBoundaryLifecycleError('INPUT_INVALID', 'Product boundary update requires an exact product identity, expected version, source key, authority, and complete boundary object.');
  if (!validAuthority(input.authority) || !validAuthority(input.productBoundary.authority)) throw new ProductBoundaryLifecycleError('AUTHORITY_INVALID', 'Product boundary successors require named human or adopted policy authority; agents and services cannot authorize the change.');
  if (!Array.isArray(input.sourceRefs) || input.sourceRefs.some((value) => !validRef(value) || value.namespace !== namespace)) throw new ProductBoundaryLifecycleError('SOURCE_REFS_INVALID', 'Product boundary source references must be exact same-namespace refs.');
  validateRepositoryDisposition(input.productBoundary.repositoryDisposition, namespace);
}
function validAuthority(value) { return isObject(value) && ['human', 'policy'].includes(value.kind) && nonEmpty(value.id); }
function validateRepositoryDisposition(value, namespace) {
  if (!isObject(value) || !['unbound', 'bound'].includes(value.state)) throw new ProductBoundaryLifecycleError('REPOSITORY_BINDING_INVALID', 'Repository disposition must be explicitly unbound or bound.');
  const hasRepository = Object.prototype.hasOwnProperty.call(value, 'repository');
  const hasBranch = Object.prototype.hasOwnProperty.call(value, 'branch');
  if (value.state === 'unbound' && (hasRepository || hasBranch)) throw new ProductBoundaryLifecycleError('REPOSITORY_BINDING_INVALID', 'An unbound product boundary cannot contain repository or branch scope.');
  if (value.state === 'bound' && (!validRef(value.repository) || !nonEmpty(value.branch) || value.repository.namespace !== namespace)) throw new ProductBoundaryLifecycleError('REPOSITORY_BINDING_INVALID', 'A bound product boundary requires one exact same-namespace repository ref and a non-empty branch.');
  if (Object.keys(value).some((key) => !['state', 'repository', 'branch'].includes(key))) throw new ProductBoundaryLifecycleError('REPOSITORY_BINDING_INVALID', 'Repository disposition contains an unsupported field.');
}
function ref(record) { return { namespace: record.namespace, logicalId: record.logicalId, recordId: record.currentRecordId ?? record.recordId, version: record.currentVersion ?? record.version }; }
function validRef(value) { return isObject(value) && nonEmpty(value.namespace) && nonEmpty(value.logicalId) && nonEmpty(value.recordId) && Number.isInteger(value.version) && value.version > 0; }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function sha256(value) { return createHash('sha256').update(value).digest('hex'); }
function canonicalJson(value) { if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value); if (typeof value === 'number') { if (!Number.isFinite(value)) throw new ProductBoundaryLifecycleError('INPUT_INVALID', 'Boundary input must contain finite numbers.'); return JSON.stringify(value); } if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; if (isObject(value)) return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`; throw new ProductBoundaryLifecycleError('INPUT_INVALID', 'Boundary input must be JSON-compatible.'); }