/**
 * SDLC repository-alias explicit merge update-DTO builder (P4-10).
 *
 * Pure validator + builder. Given the four required inputs (`alias`,
 * `into`, `actor`, `reason`) plus the current alias record, returns a
 * `RecordService.update`-shaped DTO that forward-versions the alias with
 * `reconciliationStatus: 'confirmed-duplicate'` and a fully populated
 * `metadata.audit.mergedInto` block carrying the before/after identity.
 *
 * Rejection reason codes (module-local; flow through `details.reasonCode`
 * on the generic `MUTATION_PLAN_INVALID` envelope — no new `VdbErrorCode`):
 *   - `ALIAS_MERGE_INPUT_INCOMPLETE` — any of the four inputs is missing.
 *   - `ALIAS_CANONICAL_MISMATCH`     — `into` ≠ alias's `canonicalCandidate`.
 *   - `ALIAS_ALREADY_MERGED`         — alias already `confirmed-duplicate`.
 *
 * The DTO shape mirrors `RecordService.update`'s input contract; the
 * caller (`sdlc alias merge` command) applies it via `context.records.update`.
 * `MutationPlanService` does NOT support `update-record` (see
 * `src/core/mutations/contracts.ts:26–29`), so this builder intentionally
 * emits a `RecordService.update` DTO, not a `MutationPlan`.
 */

const RECONCILIATION_STATUS = Object.freeze({
  UNREVIEWED: 'unreviewed',
  CONFIRMED_DUPLICATE: 'confirmed-duplicate',
  CONFIRMED_DISTINCT: 'confirmed-distinct',
});

/**
 * @typedef {object} QualifiedRef
 * @property {string} namespace
 * @property {string} logicalId
 */

/**
 * @typedef {object} AliasMergeInput
 * @property {QualifiedRef} alias
 * @property {QualifiedRef} into
 * @property {string} actor
 * @property {string} reason
 * @property {string} mergedAt  — ISO timestamp (typically `context.clock.now()`)
 * @property {Record<string, unknown>} aliasRecord — current alias record (`RecordOutput` shape)
 */

/**
 * @typedef {object} AliasMergeError
 * @property {'ALIAS_MERGE_INPUT_INCOMPLETE' | 'ALIAS_CANONICAL_MISMATCH' | 'ALIAS_ALREADY_MERGED'} code
 * @property {string} message
 * @property {Record<string, unknown>} [details]
 */

function shapeOf(value) {
  if (!value || typeof value !== 'object') return null;
  const namespace = typeof value.namespace === 'string' ? value.namespace.trim() : '';
  const logicalId = typeof value.logicalId === 'string' ? value.logicalId.trim() : '';
  if (!namespace || !logicalId) return null;
  return Object.freeze({ namespace, logicalId });
}

function isEqualQualifiedRef(left, right) {
  if (!left || !right) return false;
  return left.namespace === right.namespace && left.logicalId === right.logicalId;
}

/**
 * Validate the input and the current alias record. Returns either
 * `{ ok: true, value: <AliasMergeValidated> }` or
 * `{ ok: false, error: <AliasMergeError> }`.
 *
 * @param {Partial<AliasMergeInput>} input
 * @returns {{ ok: true, value: object } | { ok: false, error: AliasMergeError }}
 */
export function validateAliasMergeInput(input) {
  const safe = input && typeof input === 'object' ? input : {};
  const alias = shapeOf(safe.alias);
  const into = shapeOf(safe.into);
  const actor = typeof safe.actor === 'string' ? safe.actor.trim() : '';
  const reason = typeof safe.reason === 'string' ? safe.reason.trim() : '';
  if (!alias || !into || !actor || !reason) {
    return { ok: false, error: Object.freeze({
      code: 'ALIAS_MERGE_INPUT_INCOMPLETE',
      message: 'sdlc alias merge requires non-empty alias, into, actor, and reason.',
      details: Object.freeze({
        aliasNamespace: alias?.namespace ?? '',
        aliasLogicalId: alias?.logicalId ?? '',
        intoNamespace: into?.namespace ?? '',
        intoLogicalId: into?.logicalId ?? '',
        actorPresent: actor.length > 0,
        reasonPresent: reason.length > 0,
      }),
    }) };
  }

  const aliasRecord = safe.aliasRecord;
  if (!aliasRecord || typeof aliasRecord !== 'object') {
    return { ok: false, error: Object.freeze({
      code: 'ALIAS_MERGE_INPUT_INCOMPLETE',
      message: 'sdlc alias merge requires the current alias record (context.records.get result).',
      details: Object.freeze({ aliasNamespace: alias.namespace, aliasLogicalId: alias.logicalId }),
    }) };
  }

  const payload = (aliasRecord.payload && typeof aliasRecord.payload === 'object') ? aliasRecord.payload : {};
  const reconciliationStatus = typeof payload.reconciliationStatus === 'string' ? payload.reconciliationStatus : '';
  if (reconciliationStatus === RECONCILIATION_STATUS.CONFIRMED_DUPLICATE) {
    return { ok: false, error: Object.freeze({
      code: 'ALIAS_ALREADY_MERGED',
      message: `Alias ${alias.namespace}:${alias.logicalId} has already been merged (reconciliationStatus === 'confirmed-duplicate').`,
      details: Object.freeze({ aliasNamespace: alias.namespace, aliasLogicalId: alias.logicalId }),
    }) };
  }

  const canonicalCandidate = shapeOf(payload.canonicalCandidate);
  if (!canonicalCandidate || !isEqualQualifiedRef(canonicalCandidate, into)) {
    return { ok: false, error: Object.freeze({
      code: 'ALIAS_CANONICAL_MISMATCH',
      message: `Alias ${alias.namespace}:${alias.logicalId} canonicalCandidate does not match the supplied --into ref.`,
      details: Object.freeze({
        aliasNamespace: alias.namespace,
        aliasLogicalId: alias.logicalId,
        expectedCanonical: canonicalCandidate ? { namespace: canonicalCandidate.namespace, logicalId: canonicalCandidate.logicalId } : null,
        suppliedInto: { namespace: into.namespace, logicalId: into.logicalId },
      }),
    }) };
  }

  const currentVersion = Number(aliasRecord.version ?? aliasRecord.currentVersion);
  if (!Number.isInteger(currentVersion) || currentVersion < 1) {
    return { ok: false, error: Object.freeze({
      code: 'ALIAS_MERGE_INPUT_INCOMPLETE',
      message: 'sdlc alias merge requires the current alias record to carry a positive integer version.',
      details: Object.freeze({ aliasNamespace: alias.namespace, aliasLogicalId: alias.logicalId, version: aliasRecord.version ?? aliasRecord.currentVersion }),
    }) };
  }

  return { ok: true, value: Object.freeze({ alias, into, actor, reason, aliasRecord, currentVersion }) };
}

/**
 * Build the `RecordService.update`-shaped DTO that the merge command
 * will apply. This is NOT a `MutationPlan` (see file header). The DTO
 * is fully frozen and deterministic given the same inputs.
 *
 * @param {AliasMergeInput & { aliasRecord: Record<string, unknown> }} input
 * @returns {{
 *   ok: true,
 *   update: {
 *     namespace: string,
 *     logicalId: string,
 *     expectedVersion: number,
 *     payload: Record<string, unknown>,
 *     metadata: Record<string, unknown>,
 *     changeReason: string,
 *   },
 *   before: { aliasRef: QualifiedRef; reconciliationStatus: string; version: number; },
 *   after: { aliasRef: QualifiedRef; reconciliationStatus: string; version: number; mergedInto: Record<string, unknown>; },
 * } | { ok: false, error: AliasMergeError }}
 */
export function buildAliasMergeUpdate(input) {
  const validated = validateAliasMergeInput(input);
  if (!validated.ok) return validated;
  const { alias, into, actor, reason, aliasRecord, currentVersion } = validated.value;
  const payload = (aliasRecord.payload && typeof aliasRecord.payload === 'object') ? aliasRecord.payload : {};
  const metadata = (aliasRecord.metadata && typeof aliasRecord.metadata === 'object') ? aliasRecord.metadata : {};
  const audit = (metadata.audit && typeof metadata.audit === 'object') ? metadata.audit : {};

  const mergedAt = typeof input.mergedAt === 'string' && input.mergedAt.trim() ? input.mergedAt : new Date(0).toISOString();
  const newPayload = Object.freeze({ ...payload, reconciliationStatus: RECONCILIATION_STATUS.CONFIRMED_DUPLICATE });
  const mergedInto = Object.freeze({
    canonicalRef: Object.freeze({ namespace: into.namespace, logicalId: into.logicalId }),
    actor,
    reason,
    beforeIdentity: Object.freeze({ namespace: alias.namespace, logicalId: alias.logicalId, version: currentVersion }),
    afterIdentity: Object.freeze({ namespace: alias.namespace, logicalId: alias.logicalId, version: currentVersion + 1 }),
    mergedAt,
  });
  const newMetadata = Object.freeze({ ...metadata, audit: Object.freeze({ ...audit, mergedInto }) });
  const update = Object.freeze({
    namespace: alias.namespace,
    logicalId: alias.logicalId,
    expectedVersion: currentVersion,
    payload: newPayload,
    metadata: newMetadata,
    changeReason: reason,
  });
  const before = Object.freeze({
    aliasRef: Object.freeze({ namespace: alias.namespace, logicalId: alias.logicalId }),
    reconciliationStatus: typeof payload.reconciliationStatus === 'string' ? payload.reconciliationStatus : 'unreviewed',
    version: currentVersion,
  });
  const after = Object.freeze({
    aliasRef: Object.freeze({ namespace: alias.namespace, logicalId: alias.logicalId }),
    reconciliationStatus: RECONCILIATION_STATUS.CONFIRMED_DUPLICATE,
    version: currentVersion + 1,
    mergedInto,
  });
  return { ok: true, update, before, after };
}

export const _internal = Object.freeze({ RECONCILIATION_STATUS });