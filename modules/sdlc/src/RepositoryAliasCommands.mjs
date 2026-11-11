/**
 * SDLC repository-alias detection + explicit reconciliation command
 * factory (P4-10).
 *
 * Constructs two commands:
 *
 *   - `sdlc alias detect` — read-only; surfaces collision findings
 *     without altering any data. Calls `context.records.list` once per
 *     SDLC logical type in scope (4 calls total: `component`,
 *     `external-dependency`, `repository`, `repository-alias`) and
 *     composes the result through `detectAliasCollisions`. Never calls
 *     `context.records.update` or `context.mutationPlans.execute`.
 *
 *   - `sdlc alias merge` — explicit, attributed, auditable forward-version
 *     of one `repository-alias` record. Reads the current alias via
 *     `context.records.get`, validates the four required inputs through
 *     `validateAliasMergeInput`, builds a `RecordService.update`-shaped
 *     DTO via `buildAliasMergeUpdate`, and applies it via
 *     `context.records.update` exactly once on the happy path and `0`
 *     times on `ALIAS_MERGE_INPUT_INCOMPLETE`.
 *
 * Per the step file's non-negotiable boundary: detection logic, the
 * explicit reconciliation command, and its audit trail all live in the
 * SDLC module. No `src/core/` edits, no new `VdbErrorCode`, no new
 * generic migration.
 */

import { detectAliasCollisions } from './RepositoryAliasDetection.mjs';
import { buildAliasMergeUpdate, validateAliasMergeInput } from './RepositoryAliasMergeMutationPlanBuilder.mjs';

const SDLC_LOGICAL_TYPES = Object.freeze(['component', 'external-dependency', 'repository', 'repository-alias']);

export class AliasMergeCommandError extends Error {
  constructor(reasonCode, message, details = {}) {
    super(message);
    this.name = 'AliasMergeCommandError';
    this.code = reasonCode;
    this.reasonCode = reasonCode;
    Object.assign(this, details);
  }
}

/**
 * Parse the `--alias <namespace:logicalId>` flag into a qualified ref.
 * Mirrors P4-02's `resolveCrossNamespaceEndpoint` shape (non-empty
 * `namespace`, non-empty `logicalId`; rejects bare local IDs).
 */
function parseQualifiedRef(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const colon = trimmed.indexOf(':');
  if (colon <= 0 || colon === trimmed.length - 1) return null;
  const namespace = trimmed.slice(0, colon).trim();
  const logicalId = trimmed.slice(colon + 1).trim();
  if (!namespace || !logicalId) return null;
  return Object.freeze({ namespace, logicalId });
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * @param {unknown} _runtime — passed by `vdbDomainModule.createCommands` for parity
 *   with the other module command factories; the alias commands consume no
 *   runtime fields (they use `VdbCommandContext` only).
 */
export function createRepositoryAliasCommands(_runtime) {
  return [aliasDetectCommand, aliasMergeCommand];
}

const aliasDetectCommand = {
  apiVersion: 1,
  name: 'sdlc alias detect',
  command: 'sdlc alias detect',
  describe: 'Detect repository-alias / proxy collisions in the requesting namespace (read-only; no merge)',
  supportsCommandFile: true,
  inputSchema: {
    title: 'sdlc alias detect input',
    type: 'object',
    description: 'Normalized input for the sdlc alias detect command.',
    additionalProperties: false,
    properties: {},
  },
  builder(yargs) {
    return yargs;
  },
  parse() {
    return {};
  },
  /**
   * @param {Record<string, never>} _input
   * @param {{ namespace: string; records: { list: (opts: { namespace: string; logicalType: string }) => Promise<{ records: unknown[] }> } }} context
   */
  async run(_input, context) {
    if (!context || !context.records || typeof context.records.list !== 'function') {
      throw new AliasMergeCommandError('ALIAS_MERGE_INPUT_INCOMPLETE', 'sdlc alias detect requires VdbCommandContext.records.list');
    }
    if (!isNonEmptyString(context.namespace)) {
      throw new AliasMergeCommandError('ALIAS_MERGE_INPUT_INCOMPLETE', 'sdlc alias detect requires context.namespace');
    }

    const collected = [];
    for (const logicalType of SDLC_LOGICAL_TYPES) {
      const result = await context.records.list({ namespace: context.namespace, logicalType });
      if (result && Array.isArray(result.records)) {
        for (const record of result.records) collected.push(record);
      }
    }

    const aliases = collected.filter((record) => record && record.logicalType === 'repository-alias' && record.payload && record.payload.reconciliationStatus === 'unreviewed');
    const aliasCandidateNamespaces = new Set();
    for (const alias of aliases) {
      const canonical = alias.payload && alias.payload.canonicalCandidate;
      if (canonical && typeof canonical.namespace === 'string' && canonical.namespace) {
        if (canonical.namespace !== context.namespace) aliasCandidateNamespaces.add(canonical.namespace);
      }
    }
    const CANDIDATE_TYPES_FOR_NAMESPACE = Object.freeze(['component', 'external-dependency', 'repository']);
    for (const candidateNamespace of aliasCandidateNamespaces) {
      for (const logicalType of CANDIDATE_TYPES_FOR_NAMESPACE) {
        const result = await context.records.list({ namespace: candidateNamespace, logicalType });
        if (result && Array.isArray(result.records)) {
          for (const record of result.records) collected.push(record);
        }
      }
    }

    const findings = detectAliasCollisions(collected);
    return Object.freeze({
      status: 'detected',
      persisted: false,
      namespace: context.namespace,
      scannedLogicalTypes: Object.freeze([...SDLC_LOGICAL_TYPES]),
      scannedRecordCount: collected.length,
      findings,
    });
  },
};

const aliasMergeCommand = {
  apiVersion: 1,
  name: 'sdlc alias merge',
  command: 'sdlc alias merge',
  describe: 'Forward-version one repository-alias record with an explicit, attributed reconciliation decision (P4-10)',
  supportsCommandFile: true,
  inputSchema: {
    title: 'sdlc alias merge input',
    type: 'object',
    description: 'Normalized input for the sdlc alias merge command.',
    additionalProperties: false,
    required: ['alias', 'into', 'actor', 'reason'],
    properties: {
      alias: { type: 'string', minLength: 1, description: 'Qualified ref of the alias to be reconciled: <namespace>:<logicalId>.' },
      into: { type: 'string', minLength: 1, description: 'Qualified ref of the candidate canonical: <namespace>:<logicalId>.' },
      actor: { type: 'string', minLength: 1, description: 'Identity of the actor authorizing the merge (recorded in metadata.audit.mergedInto.actor).' },
      reason: { type: 'string', minLength: 1, description: 'Non-empty human rationale recorded in metadata.audit.mergedInto.reason.' },
    },
  },
  builder(yargs) {
    return yargs
      .option('alias', { type: 'string', demandOption: 'alias is required', description: 'Qualified ref <namespace>:<logicalId> of the alias.' })
      .option('into', { type: 'string', demandOption: 'into is required', description: 'Qualified ref <namespace>:<logicalId> of the candidate canonical.' })
      .option('actor', { type: 'string', demandOption: 'actor is required', description: 'Identity of the authorizing actor.' })
      .option('reason', { type: 'string', demandOption: 'reason is required', description: 'Human rationale for the merge.' });
  },
  parse(argv) {
    const a = argv ?? {};
    return {
      alias: a.alias !== undefined ? String(a.alias) : '',
      into: a.into !== undefined ? String(a.into) : '',
      actor: a.actor !== undefined ? String(a.actor) : '',
      reason: a.reason !== undefined ? String(a.reason) : '',
    };
  },
  /**
   * @param {{ alias: string; into: string; actor: string; reason: string }} input
   * @param {{ namespace: string; records: { get: (logicalId: string, namespace: string) => Promise<Record<string, unknown>>; update: (logicalId: string, input: Record<string, unknown>, namespace: string) => Promise<Record<string, unknown>> }; clock: { now: () => string }; dryRun?: boolean }} context
   */
  async run(input, context) {
    if (!context || !context.records || typeof context.records.get !== 'function' || typeof context.records.update !== 'function') {
      throw new AliasMergeCommandError('ALIAS_MERGE_INPUT_INCOMPLETE', 'sdlc alias merge requires VdbCommandContext.records.get and .update');
    }
    if (!context.clock || typeof context.clock.now !== 'function') {
      throw new AliasMergeCommandError('ALIAS_MERGE_INPUT_INCOMPLETE', 'sdlc alias merge requires VdbCommandContext.clock.now');
    }

    const alias = parseQualifiedRef(input?.alias);
    const into = parseQualifiedRef(input?.into);
    const actor = isNonEmptyString(input?.actor) ? input.actor.trim() : '';
    const reason = isNonEmptyString(input?.reason) ? input.reason.trim() : '';

    if (!alias || !into || !actor || !reason) {
      const validation = validateAliasMergeInput({ alias, into, actor, reason, aliasRecord: null });
      throw new AliasMergeCommandError(validation.error.code, validation.error.message, validation.error.details);
    }

    const aliasRecord = await context.records.get(alias.logicalId, alias.namespace).catch((error) => {
      if (error && error.code === 'NOT_FOUND') return null;
      throw error;
    });

    const validation = validateAliasMergeInput({ alias, into, actor, reason, aliasRecord });
    if (!validation.ok) {
      throw new AliasMergeCommandError(validation.error.code, validation.error.message, validation.error.details);
    }

    const mergedAt = context.clock.now();
    const built = buildAliasMergeUpdate({ alias, into, actor, reason, aliasRecord, mergedAt });
    if (!built.ok) {
      throw new AliasMergeCommandError(built.error.code, built.error.message, built.error.details);
    }

    if (context.dryRun) {
      return Object.freeze({
        status: 'planned',
        persisted: false,
        dryRun: true,
        alias: Object.freeze({ namespace: built.update.namespace, logicalId: built.update.logicalId }),
        before: built.before,
        after: built.after,
      });
    }

    const updated = await context.records.update(built.update.logicalId, {
      expectedVersion: built.update.expectedVersion,
      payload: built.update.payload,
      metadata: built.update.metadata,
      changeReason: built.update.changeReason,
    }, built.update.namespace);

    return Object.freeze({
      status: 'merged',
      persisted: true,
      alias: Object.freeze({ namespace: built.update.namespace, logicalId: built.update.logicalId, versionId: updated?.recordId ?? null }),
      before: built.before,
      after: built.after,
    });
  },
};