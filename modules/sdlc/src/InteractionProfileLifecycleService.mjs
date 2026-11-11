import { createHash } from 'node:crypto';

const LOGICAL_TYPE = 'interaction-profile';
const EXTENSION = 'sdlc.interaction-profile-lifecycle';
const TECHNICAL_LEVELS = new Set(['guided', 'product-aware', 'technical', 'mixed']);

export class InteractionProfileLifecycleError extends Error {
  constructor(reasonCode, message) { super(message); this.name = 'InteractionProfileLifecycleError'; this.code = `SDLC_INTERACTION_PROFILE_${reasonCode}`; this.reasonCode = reasonCode; }
}

export class InteractionProfileLifecycleService {
  constructor(records) { this.records = records; }

  async update(input, { namespace, dryRun = false } = {}) {
    validateInput(input, namespace);
    const product = await this.records.get(input.product.logicalId, namespace).catch((error) => { if (error?.code === 'NOT_FOUND') return null; throw error; });
    if (!product || product.logicalType !== 'product') throw new InteractionProfileLifecycleError('PRODUCT_INVALID', 'Interaction profile requires an exact product record.');
    const productRef = await exactCurrent(this.records, input.product.logicalId, namespace);
    if (!sameRef(productRef, input.product)) throw new InteractionProfileLifecycleError('PRODUCT_VERSION_INVALID', 'The supplied product reference is not the current exact product version.');
    const digest = `sha256:${sha256(canonicalJson({ product: input.product, preferences: input.preferences, authority: input.authority, sourceRefs: input.sourceRefs }))}`;
    const existing = await findSource(this.records, namespace, input.sourceIdempotencyKey);
    if (existing) {
      const prior = existing.payload?.lifecycle;
      if (prior?.requestDigest !== digest) throw new InteractionProfileLifecycleError('IDEMPOTENCY_CONFLICT', `The source idempotency key was already used for different interaction preferences (stored=${prior?.requestDigest ?? 'missing'}, received=${digest}).`);
      return Object.freeze({ status: 'unchanged', persisted: true, record: ref(existing), requestDigest: digest });
    }
    const current = input.logicalId ? await currentProfile(this.records, input.logicalId, namespace) : null;
    if (current && current.logicalType !== LOGICAL_TYPE) throw new InteractionProfileLifecycleError('TYPE_INVALID', 'The successor identity is not an interaction-profile record.');
    if (current && input.expectedVersion !== current.currentVersion) throw new InteractionProfileLifecycleError('VERSION_CONFLICT', 'The interaction-profile version is stale.');
    const payload = { kind: 'presentation-only', product: structuredClone(input.product), preferences: structuredClone(input.preferences), authority: structuredClone(input.authority), sourceRefs: structuredClone(input.sourceRefs), lifecycle: { sourceIdempotencyKey: input.sourceIdempotencyKey, requestDigest: digest, ...(current ? { predecessor: ref(current) } : {}) } };
    if (dryRun) return Object.freeze({ status: 'planned', persisted: false, payload, requestDigest: digest, predecessor: current ? ref(current) : undefined });
    try {
      if (!current) {
        const created = await this.records.create({ namespace, logicalType: LOGICAL_TYPE, recordKind: 'user', logicalId: input.logicalId, title: input.title ?? 'Interaction preferences', payload });
        return Object.freeze({ status: 'created', persisted: true, record: ref(created), requestDigest: digest });
      }
      const updated = await this.records.update(current.logicalId, { expectedVersion: input.expectedVersion, title: input.title ?? current.title, payload, changeReason: 'interaction profile successor' }, namespace);
      return Object.freeze({ status: 'created', persisted: true, predecessor: ref(current), record: { namespace, logicalId: updated.logicalId, recordId: updated.recordId, version: updated.version }, requestDigest: digest });
    } catch (error) {
      if (error?.code === 'VERSION_CONFLICT') throw new InteractionProfileLifecycleError('VERSION_CONFLICT', 'The interaction-profile version is stale.');
      throw error;
    }
  }
}

async function findSource(records, namespace, key) { const listed = await records.list({ namespace, logicalType: LOGICAL_TYPE, limit: 1000 }); for (const record of listed.records) { const history = await records.getHistory(record.logicalId, namespace); const found = history.find((version) => version.payload?.lifecycle?.sourceIdempotencyKey === key); if (found) return found; } return null; }
async function exactCurrent(records, logicalId, namespace) { const history = await records.getHistory(logicalId, namespace); const current = history.find((record) => record.isCurrent) ?? history.at(-1); if (!current) throw new InteractionProfileLifecycleError('NOT_FOUND', 'The exact current interaction-profile version was not found.'); return { namespace, logicalId: current.logicalId, recordId: current.recordId, version: current.version, currentRecordId: current.recordId, currentVersion: current.version, ...(current.payload ? { payload: current.payload } : {}) }; }
async function currentProfile(records, logicalId, namespace) { try { const current = await exactCurrent(records, logicalId, namespace); if (current.payload?.kind !== 'presentation-only') return { ...current, logicalType: 'invalid' }; return { ...current, logicalType: LOGICAL_TYPE }; } catch (error) { if (error?.code === 'NOT_FOUND' || error?.reasonCode === 'NOT_FOUND') return null; throw error; } }
function validateInput(input, namespace) {
  if (!input || typeof input !== 'object' || !nonEmpty(namespace) || !nonEmpty(input.logicalId) || !nonEmpty(input.sourceIdempotencyKey) || !validRef(input.product) || !Array.isArray(input.sourceRefs) || input.sourceRefs.length === 0 || input.sourceRefs.some((ref) => !validRef(ref) || ref.namespace !== namespace) || !validActor(input.authority) || !validPreferences(input.preferences)) throw new InteractionProfileLifecycleError('INPUT_INVALID', 'Interaction profile requires an exact product, source refs, human authority, source key, and complete preferences.');
  if (input.product.namespace !== namespace) throw new InteractionProfileLifecycleError('CROSS_NAMESPACE', 'The product reference must remain in the selected namespace.');
  if (input.expectedVersion !== undefined && (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 1)) throw new InteractionProfileLifecycleError('VERSION_INVALID', 'Expected profile version must be positive.');
}
function validPreferences(value) { return value && typeof value === 'object' && !Array.isArray(value) && TECHNICAL_LEVELS.has(value.technicalLevel) && typeof value.plainLanguageFirst === 'boolean' && typeof value.explainTermsOnFirstUse === 'boolean' && Number.isInteger(value.preferredQuestionBatchSize) && value.preferredQuestionBatchSize >= 1 && value.preferredQuestionBatchSize <= 20 && typeof value.showRecommendationBeforeDetail === 'boolean' && typeof value.includeTradeoffs === 'boolean' && typeof value.includeTechnicalDetailOnRequest === 'boolean' && Object.keys(value).length === 7; }
function validRef(value) { return value && typeof value === 'object' && nonEmpty(value.namespace) && nonEmpty(value.logicalId) && nonEmpty(value.recordId) && Number.isInteger(value.version) && value.version > 0; }
function validActor(value) { return value && value.kind === 'human' && nonEmpty(value.id); }
function sameRef(left, right) { return left.namespace === right.namespace && left.logicalId === right.logicalId && left.recordId === right.recordId && left.version === right.version; }
function ref(record) { return { namespace: record.namespace, logicalId: record.logicalId, recordId: record.currentRecordId ?? record.recordId, version: record.currentVersion ?? record.version }; }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function sha256(value) { return createHash('sha256').update(value, 'utf8').digest('hex'); }
function canonicalJson(value) { if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value); if (typeof value === 'number') return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; if (typeof value === 'object') return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`; throw new InteractionProfileLifecycleError('INPUT_INVALID', 'Interaction profile input must be JSON-compatible.'); }