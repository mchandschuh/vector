import { createHash } from 'node:crypto';

const EXTENSION = 'sdlc.architecture-drivers';
const DRIVER_ID = /^DRV-[A-Za-z0-9][A-Za-z0-9._-]*$/u;
const SOURCE_KINDS = new Set(['requirement', 'risk']);
const QUALITY_KINDS = new Set(['quality', 'risk', 'operability']);
const ALLOWED_TOP_LEVEL = new Set(['decisionRef', 'sourceIdempotencyKey', 'drivers']);

export const architectureDriverScenarioInputSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'SDLC architecture-driver scenario input',
  description: 'Closed non-authoritative architecture-driver structure over exact current requirement/risk refs. It does not select technology, finalize decisions, or evaluate architecture readiness.',
  type: 'object',
  additionalProperties: false,
  required: ['decisionRef', 'sourceIdempotencyKey', 'drivers'],
  properties: {
    decisionRef: exactRef('Exact current architecture decision record to extend.'),
    sourceIdempotencyKey: { type: 'string', minLength: 1, maxLength: 256 },
    drivers: {
      type: 'array', minItems: 1, maxItems: 50, uniqueItems: true,
      items: {
        type: 'object', additionalProperties: false,
        required: ['id', 'title', 'qualityKind', 'sources', 'scenario'],
        properties: {
          id: { type: 'string', pattern: '^DRV-[A-Za-z0-9][A-Za-z0-9._-]*$' },
          title: { type: 'string', minLength: 1, maxLength: 300 },
          qualityKind: { type: 'string', enum: [...QUALITY_KINDS] },
          sources: { type: 'array', minItems: 1, maxItems: 20, items: sourceRefSchema() },
          scenario: {
            type: 'object', additionalProperties: false,
            required: ['stimulusContext', 'affectedBehaviorQuality', 'response', 'assumptions', 'measurementGaps'],
            properties: {
              stimulusContext: { type: 'string', minLength: 1, maxLength: 2000 },
              affectedBehaviorQuality: { type: 'string', minLength: 1, maxLength: 1000 },
              response: { type: 'string', minLength: 1, maxLength: 2000 },
              assumptions: { type: 'array', maxItems: 20, items: { type: 'string', minLength: 1, maxLength: 500 } },
              measurementGaps: { type: 'array', maxItems: 20, items: { type: 'string', minLength: 1, maxLength: 500 } },
            },
          },
        },
      },
    },
  },
};

export class ArchitectureDriverScenarioError extends Error {
  constructor(reasonCode, message) {
    super(message);
    this.name = 'ArchitectureDriverScenarioError';
    this.code = `SDLC_ARCHITECTURE_DRIVER_${reasonCode}`;
    this.reasonCode = reasonCode;
  }
}

export class ArchitectureDriverScenarioService {
  constructor(records) {
    if (!records || typeof records.get !== 'function' || typeof records.update !== 'function') {
      throw new ArchitectureDriverScenarioError('RECORDS_FACADE_REQUIRED', 'Architecture-driver scenarios require the generic records façade.');
    }
    this.records = records;
  }

  async apply(input, { namespace } = {}) {
    const normalized = normalizeInput(input, namespace);
    const decision = await this.get(normalized.decisionRef);
    if (decision.logicalType !== 'decision' || decision.payload?.kind !== 'architecture') fail('DECISION_INVALID', 'The target must be an architecture decision record.');
    const decisionRef = await this.currentRef(decision);
    if (!sameRef(decisionRef, normalized.decisionRef)) fail('DECISION_STALE', 'The architecture decision reference is not current.');
    const sources = await this.validateSources(normalized.drivers);
    const requestDigest = digest({ decisionScope: { namespace: normalized.decisionRef.namespace, logicalId: normalized.decisionRef.logicalId }, drivers: normalized.drivers });
    const extension = decision.payload?.extensions?.[EXTENSION];
    const prior = extension?.requests?.[normalized.sourceIdempotencyKey];
    if (prior) {
      if (prior.requestDigest !== requestDigest) fail('IDEMPOTENCY_CONFLICT', 'The architecture-driver source key was already used for different content.');
      return result('unchanged', decision, extension.drivers, requestDigest, true);
    }
    const payload = structuredClone(decision.payload);
    payload.extensions = {
      ...(payload.extensions ?? {}),
      [EXTENSION]: {
        version: 1,
        drivers: normalized.drivers,
        sourceDigest: digest(normalized.drivers),
        requests: { ...(extension?.requests ?? {}), [normalized.sourceIdempotencyKey]: { requestDigest } },
      },
    };
    const updated = await this.records.update(decision.logicalId, { expectedVersion: decision.currentVersion ?? decision.version, payload, changeReason: 'architecture-driver scenarios updated' }, decision.namespace);
    return result('created', updated, normalized.drivers, requestDigest, false, sources);
  }

  async evaluate(decisionRef, drivers) {
    const normalizedRef = exact(decisionRef, undefined, 'decisionRef');
    const normalizedDrivers = normalizeDrivers(drivers);
    const evaluations = [];
    for (const driver of normalizedDrivers) {
      const sourceStates = [];
      for (const source of driver.sources) {
        const record = await this.get(source.ref);
        const currentRef = await this.currentRef(record);
        sourceStates.push({ ref: source.ref, current: sameRef(currentRef, source.ref), logicalType: record.logicalType });
      }
      evaluations.push(Object.freeze({ driverId: driver.id, status: sourceStates.every((state) => state.current) ? 'current' : 'stale', sourceStates }));
    }
    return Object.freeze({ status: 'evaluated', authoritative: false, ready: false, decisionRef: normalizedRef, evaluations: Object.freeze(evaluations) });
  }

  async validateSources(drivers) {
    const sources = [];
    for (const driver of drivers) {
      for (const source of driver.sources) {
        const record = await this.get(source.ref);
        if (!sameRef(await this.currentRef(record), source.ref)) fail('SOURCE_STALE', `Source ${source.ref.logicalId} is not current.`);
        const expectedType = source.kind === 'requirement' ? 'requirement' : 'planning-issue';
        if (record.logicalType !== expectedType) fail('SOURCE_TYPE_INVALID', `Source ${source.ref.logicalId} must be a ${expectedType} record.`);
        sources.push(source.ref);
      }
    }
    return sources;
  }

  async get(source) {
    try { return await this.records.get(source.logicalId, source.namespace); } catch (error) {
      if (error?.code === 'NOT_FOUND') fail('SOURCE_NOT_FOUND', `Record ${source.logicalId} was not found.`);
      throw error;
    }
  }

  async currentRef(record) {
    if (record.currentRecordId || record.recordId) return ref(record);
    if (typeof this.records.getHistory !== 'function') fail('CURRENT_REF_UNAVAILABLE', `The current immutable reference for ${record.logicalId} is unavailable.`);
    const history = await this.records.getHistory(record.logicalId, record.namespace);
    const current = history.find((entry) => entry.isCurrent) ?? history.at(-1);
    if (!current) fail('SOURCE_NOT_FOUND', `Record ${record.logicalId} has no current version.`);
    return ref(current);
  }
}

export function validateArchitectureDriverScenario(input, { namespace } = {}) {
  const normalized = normalizeInput(input, namespace);
  return Object.freeze({ status: 'valid', persisted: false, authoritative: false, selectsTechnology: false, ready: false, drivers: Object.freeze(normalized.drivers), digest: digest(normalized.drivers) });
}

function result(status, record, drivers, requestDigest, replayed, sources = []) {
  return Object.freeze({ status, persisted: status !== 'unchanged', replayed, authoritative: false, selectsTechnology: false, ready: false, decision: ref(record), drivers: Object.freeze(drivers), sourceRefs: Object.freeze(sources), requestDigest });
}

function normalizeInput(input, namespace) {
  if (!isObject(input)) fail('INPUT_INVALID', 'Architecture-driver input must be an object.');
  if (Object.keys(input).some((key) => !ALLOWED_TOP_LEVEL.has(key))) fail('UNKNOWN_FIELD', 'Architecture-driver input contains an unsupported field.');
  if (!nonEmpty(input.sourceIdempotencyKey)) fail('IDEMPOTENCY_KEY_INVALID', 'sourceIdempotencyKey must be non-empty.');
  const decisionRef = exact(input.decisionRef, namespace, 'decisionRef');
  return { decisionRef, sourceIdempotencyKey: input.sourceIdempotencyKey.trim(), drivers: normalizeDrivers(input.drivers) };
}

function normalizeDrivers(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > 50) fail('DRIVERS_INVALID', 'drivers must contain one to fifty entries.');
  const ids = new Set();
  const result = value.map((driver) => {
    if (!isObject(driver) || !DRIVER_ID.test(driver.id ?? '') || ids.has(driver.id)) fail('DRIVER_INVALID', 'Each driver requires a unique DRV-* id.');
    ids.add(driver.id);
    if (!nonEmpty(driver.title) || !QUALITY_KINDS.has(driver.qualityKind)) fail('DRIVER_INVALID', 'Each driver requires a title and bounded qualityKind.');
    const sources = normalizeSources(driver.sources);
    const scenario = normalizeScenario(driver.scenario);
    return { id: driver.id, title: driver.title.trim(), qualityKind: driver.qualityKind, sources, scenario };
  });
  return result.sort((left, right) => left.id.localeCompare(right.id));
}

function normalizeSources(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > 20) fail('SOURCES_INVALID', 'Every driver requires one to twenty sources.');
  const seen = new Set();
  return value.map((source) => {
    if (!isObject(source) || !SOURCE_KINDS.has(source.kind)) fail('SOURCE_INVALID', 'Every source requires kind requirement or risk.');
    const sourceRef = exact(source.ref, undefined, 'source');
    const key = `${source.kind}:${canonicalJson(sourceRef)}`;
    if (seen.has(key)) fail('SOURCE_DUPLICATE', 'Driver sources must be unique.');
    seen.add(key);
    return { kind: source.kind, ref: sourceRef };
  }).sort((left, right) => `${left.kind}:${left.ref.logicalId}`.localeCompare(`${right.kind}:${right.ref.logicalId}`));
}

function normalizeScenario(value) {
  if (!isObject(value) || !nonEmpty(value.stimulusContext) || !nonEmpty(value.affectedBehaviorQuality) || !nonEmpty(value.response)) fail('SCENARIO_INVALID', 'Scenario requires stimulusContext, affectedBehaviorQuality, and response.');
  return { stimulusContext: value.stimulusContext.trim(), affectedBehaviorQuality: value.affectedBehaviorQuality.trim(), response: value.response.trim(), assumptions: strings(value.assumptions, 'assumptions'), measurementGaps: strings(value.measurementGaps, 'measurementGaps') };
}

function strings(value, field) { if (!Array.isArray(value) || value.length > 20 || value.some((item) => !nonEmpty(item))) fail('SCENARIO_INVALID', `${field} must contain bounded non-empty strings.`); return [...new Set(value.map((item) => item.trim()))].sort(); }
function exact(value, namespace, field) { if (!isObject(value) || !nonEmpty(value.namespace) || !nonEmpty(value.logicalId) || !nonEmpty(value.recordId) || !Number.isInteger(value.version) || value.version < 1) fail(`${field.toUpperCase()}_INVALID`, `${field} requires an exact immutable reference.`); if (namespace && value.namespace !== namespace) fail('NAMESPACE_MISMATCH', `${field} must remain in the selected namespace.`); return { namespace: value.namespace.trim(), logicalId: value.logicalId.trim(), recordId: value.recordId.trim(), version: value.version }; }
function ref(record) { return { namespace: record.namespace, logicalId: record.logicalId, recordId: record.currentRecordId ?? record.recordId, version: record.currentVersion ?? record.version }; }
function sameRef(left, right) { return left.namespace === right.namespace && left.logicalId === right.logicalId && left.recordId === right.recordId && left.version === right.version; }
function sourceRefSchema() { return { type: 'object', additionalProperties: false, required: ['kind', 'ref'], properties: { kind: { type: 'string', enum: [...SOURCE_KINDS] }, ref: exactRef('Exact immutable requirement or risk source.') } }; }
function exactRef(description) { return { type: 'object', additionalProperties: false, required: ['namespace', 'logicalId', 'recordId', 'version'], description, properties: { namespace: { type: 'string', minLength: 1 }, logicalId: { type: 'string', minLength: 1 }, recordId: { type: 'string', minLength: 1 }, version: { type: 'integer', minimum: 1 } } }; }
function digest(value) { return `sha256:${createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex')}`; }
function canonicalJson(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; return `{${Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`; }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function fail(reasonCode, message) { throw new ArchitectureDriverScenarioError(reasonCode, message); }