import { createHash } from 'node:crypto';

const MAX_COMMAND_LENGTH = 2_000;
const SOURCE_TYPES = Object.freeze({ repository: ['repository'], product: ['product'], scope: ['feature', 'work-item'], policy: ['execution-policy-profile'], testStrategy: ['test-case'], requirement: ['requirement'] });

export class BoundedIntakeError extends Error {
  constructor(readonlyReason, message) {
    super(message);
    this.name = 'BoundedIntakeError';
    this.code = `SDLC_INTAKE_${readonlyReason}`;
    this.reasonCode = readonlyReason;
  }
}

export class BoundedIntakeService {
  constructor(records, mutationPlans) {
    this.records = records;
    this.mutationPlans = mutationPlans;
  }

  async intake(input, { namespace, dryRun = false } = {}) {
    const normalized = validateAndNormalize(input, namespace);
    const digest = `sha256:${sha256(canonicalJson(canonicalIdentity(normalized)))}`;
    const commandLogicalId = `p8_command_${sha256(normalized.sourceIdempotencyKey).slice(0, 32)}`;
    const existing = await this.current(commandLogicalId, namespace);
    const exactSources = await this.resolveSources(normalized, namespace);
    const requirementLogicalId = `p8_requirement_${sha256(digest).slice(0, 32)}`;
    const workItemLogicalId = `p8_work_item_${sha256(digest).slice(0, 32)}`;
    const requirementRef = plannedRef(namespace, requirementLogicalId);
    const workItemRef = plannedRef(namespace, workItemLogicalId);
    const provenance = Object.freeze({ intakeDigest: digest, commandRef: plannedRef(namespace, commandLogicalId), requirementRef, workItemRef, sourceRefs: exactSources, sourceIdempotencyKey: normalized.sourceIdempotencyKey, correlationId: normalized.correlationId, actor: normalized.actor });
    const criteria = normalized.acceptanceCriteria.map((criterion) => ({ id: criterion.criterionId, statement: criterion.statement }));
    const operations = [
      {
        op: 'create-record', ref: 'command', input: {
          namespace, logicalType: 'external-reference', recordKind: 'internal', logicalId: commandLogicalId,
          title: 'P8 bounded originating command',
          payload: { reference: { system: 'vector-human-command', externalId: normalized.sourceIdempotencyKey, objectKind: 'raw-command' }, extensions: { 'sdlc.phase8.intake': { rawCommand: normalized.command.text, actor: normalized.actor, correlationId: normalized.correlationId, intakeDigest: digest, sourceIdempotencyKey: normalized.sourceIdempotencyKey, sourceRefs: exactSources, requirementRef, workItemRef } } },
        },
      },
      {
        op: 'create-record', ref: 'requirement', input: {
          namespace, logicalType: 'requirement', recordKind: 'internal', logicalId: requirementLogicalId,
          title: `Bounded requirement: ${normalized.command.text}`,
          payload: { kind: 'functional', status: 'draft', acceptanceCriteria: criteria, extensions: { 'sdlc.phase8.intake': provenance } },
        },
      },
      {
        op: 'create-record', ref: 'work-item', input: {
          namespace, logicalType: 'work-item', recordKind: 'internal', logicalId: workItemLogicalId,
          title: `Bounded work: ${normalized.command.text}`,
          payload: { kind: 'task', status: 'draft', extensions: { 'sdlc.phase8.intake': { ...provenance, requirementRef, branch: normalized.branch } } },
        },
      },
      { op: 'create-relationship', ref: 'command-references-requirement', input: { namespace, predicate: 'references', category: 'logical', source: { ref: 'command' }, target: { ref: 'requirement' }, actorId: normalized.actor.id, reason: 'Bounded intake command provenance.' } },
      { op: 'create-relationship', ref: 'requirement-decomposes-work', input: { namespace, predicate: 'decomposes', category: 'logical', source: { ref: 'requirement' }, target: { ref: 'work-item' }, actorId: normalized.actor.id, reason: 'Bounded intake scoped work draft.' } },
    ];
    if (dryRun) return Object.freeze({ status: 'planned', persisted: false, command: operations[0].input, requirement: operations[1].input, workItem: operations[2].input, intakeDigest: digest });
    let receipt;
    try {
      receipt = await this.mutationPlans.execute({ idempotency: { namespace, sourceAuthority: 'sdlc-bounded-intake', key: normalized.sourceIdempotencyKey, canonicalPlanFingerprint: digest }, operations });
    } catch (error) {
      if (error?.code === 'MUTATION_PLAN_CONFLICT') throw new BoundedIntakeError('IDEMPOTENCY_CONFLICT', 'The source idempotency key was already used for different intake content.');
      throw error;
    }
    const status = existing ? 'unchanged' : 'created';
    return Object.freeze({ status, persisted: true, commandRef: resultRef(namespace, commandLogicalId, receipt, 'command'), requirementRef: resultRef(namespace, requirementLogicalId, receipt, 'requirement'), workItemRef: resultRef(namespace, workItemLogicalId, receipt, 'work-item'), intakeDigest: digest, receipt });
  }

  async current(logicalId, namespace) {
    try { return await this.records.get(logicalId, namespace); } catch { return null; }
  }

  async resolveSources(input, namespace) {
    const refs = { repository: input.repository, product: input.product, scope: input.scope, policy: input.policy, requirement: input.requirement, testStrategy: input.testStrategy, acceptanceCriteria: input.acceptanceCriteria.map((criterion) => criterion.requirement) };
    const resolved = {};
    for (const [name, values] of Object.entries(refs)) {
      const list = Array.isArray(values) ? values : [values];
      resolved[name] = [];
      for (const supplied of list) {
        if (supplied.namespace !== namespace) throw new BoundedIntakeError('CROSS_NAMESPACE', `The ${name} reference must remain in namespace '${namespace}'.`);
        const history = await this.records.getHistory(supplied.logicalId, supplied.namespace).catch(() => { throw new BoundedIntakeError('REFERENCE_UNAVAILABLE', `The ${name} reference is unavailable.`); });
        const exact = history.find((candidate) => candidate.recordId === supplied.recordId && candidate.version === supplied.version);
        if (!exact) throw new BoundedIntakeError('EXACT_REFERENCE_REQUIRED', `The ${name} reference does not identify an available exact record version.`);
        const allowed = SOURCE_TYPES[name] ?? ['requirement'];
        if (!allowed.includes(exact.logicalType)) throw new BoundedIntakeError('REFERENCE_TYPE_MISMATCH', `The ${name} reference must identify ${allowed.join(' or ')}.`);
        resolved[name].push(Object.freeze({ namespace: exact.namespace, logicalId: exact.logicalId, recordId: exact.recordId, version: exact.version }));
      }
    }
    const requirement = await this.records.getHistory(input.requirement.logicalId, namespace);
    const requirementVersion = requirement.find((candidate) => candidate.recordId === input.requirement.recordId && candidate.version === input.requirement.version);
    for (const criterion of input.acceptanceCriteria) {
      const declared = requirementVersion?.payload?.acceptanceCriteria?.find((candidate) => candidate.id === criterion.criterionId);
      if (!declared || typeof declared.statement !== 'string' || declared.statement !== criterion.statement) throw new BoundedIntakeError('CRITERION_NOT_EXACT', `Criterion '${criterion.criterionId}' is not an exact member of the supplied requirement version.`);
    }
    return Object.freeze({ repository: resolved.repository[0], product: resolved.product[0], scope: resolved.scope[0], policy: resolved.policy[0], requirement: resolved.requirement[0], testStrategy: resolved.testStrategy[0], acceptanceCriteria: resolved.acceptanceCriteria });
  }
}

function validateAndNormalize(input, namespace) {
  if (!input || typeof input !== 'object') throw new BoundedIntakeError('INVALID_INPUT', 'A bounded intake object is required.');
  const text = input.command?.text;
  if (typeof text !== 'string' || text.length === 0 || text.length > MAX_COMMAND_LENGTH || !text.trim()) throw new BoundedIntakeError('COMMAND_INVALID', 'The originating human command must be non-empty and at most 2,000 characters.');
  if (input.command?.source?.kind !== 'human' || !nonEmpty(input.command.source.id)) throw new BoundedIntakeError('ACTOR_INVALID', 'Bounded intake requires a human command source.');
  if (!nonEmpty(input.sourceIdempotencyKey) || !nonEmpty(input.correlationId) || !nonEmpty(input.branch) || !nonEmpty(namespace)) throw new BoundedIntakeError('REQUIRED_INPUT_MISSING', 'Source idempotency, correlation, namespace, and branch are required.');
  const refs = ['repository', 'product', 'scope', 'policy', 'requirement', 'testStrategy'];
  for (const name of refs) assertRef(input[name], name);
  if (!Array.isArray(input.acceptanceCriteria) || input.acceptanceCriteria.length === 0) throw new BoundedIntakeError('CRITERIA_REQUIRED', 'At least one exact acceptance criterion is required.');
  const criteria = input.acceptanceCriteria.map((criterion) => { assertRef(criterion.requirement, 'criterion.requirement'); if (!nonEmpty(criterion.criterionId) || typeof criterion.statement !== 'string' || !criterion.statement.trim()) throw new BoundedIntakeError('CRITERION_INVALID', 'Each acceptance criterion requires an exact ID and statement.'); return { requirement: cleanRef(criterion.requirement), criterionId: criterion.criterionId, statement: criterion.statement }; });
  if (new Set(criteria.map((criterion) => criterion.criterionId)).size !== criteria.length) throw new BoundedIntakeError('CRITERION_DUPLICATE', 'Acceptance criterion IDs must be unique.');
  return { sourceIdempotencyKey: input.sourceIdempotencyKey.trim(), correlationId: input.correlationId.trim(), branch: input.branch.trim(), command: { text, source: { kind: 'human', id: input.command.source.id.trim() } }, actor: { kind: 'human', id: input.command.source.id.trim() }, repository: cleanRef(input.repository), product: cleanRef(input.product), scope: cleanRef(input.scope), policy: cleanRef(input.policy), requirement: cleanRef(input.requirement), testStrategy: cleanRef(input.testStrategy), acceptanceCriteria: criteria.sort((left, right) => `${left.requirement.logicalId}:${left.criterionId}`.localeCompare(`${right.requirement.logicalId}:${right.criterionId}`)) };
}

function assertRef(value, name) { if (!value || typeof value !== 'object' || !nonEmpty(value.namespace) || !nonEmpty(value.logicalId) || !nonEmpty(value.recordId) || !Number.isInteger(value.version) || value.version < 1) throw new BoundedIntakeError('REFERENCE_INVALID', `The exact ${name} reference is invalid.`); }
function cleanRef(value) { return { namespace: value.namespace.trim(), logicalId: value.logicalId.trim(), recordId: value.recordId.trim(), version: value.version }; }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function plannedRef(namespace, logicalId) { return { namespace, logicalId, recordId: `${logicalId}-v1`, version: 1 }; }
function ref(record) { return { namespace: record.namespace, logicalId: record.logicalId, recordId: record.currentRecordId ?? record.recordId, version: record.currentVersion ?? record.version }; }
function resultRef(namespace, logicalId, receipt, operationRef) { const resultId = receipt.operationReceipts.find((entry) => entry.ref === operationRef)?.resultId; return { namespace, logicalId, recordId: resultId ?? `${logicalId}-v1`, version: 1 }; }
function sha256(value) { return createHash('sha256').update(value).digest('hex'); }
function canonicalIdentity(input) {
  const { correlationId: _correlationId, command, ...identity } = input;
  return { ...identity, command: { text: command.text.trim().replace(/\s+/g, ' '), source: command.source } };
}
function canonicalJson(value) { if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value); if (typeof value === 'number') { if (!Number.isFinite(value)) throw new BoundedIntakeError('INVALID_INPUT', 'Intake numbers must be finite.'); return JSON.stringify(value); } if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; if (typeof value === 'object') return `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`; throw new BoundedIntakeError('INVALID_INPUT', 'Intake must contain JSON-compatible values.'); }
