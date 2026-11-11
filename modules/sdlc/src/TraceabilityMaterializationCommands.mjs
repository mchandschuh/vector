import { createExactTraceabilityCommands, createExactTraceabilityRecordView, traceabilityTupleKey } from './ExactTraceabilityCommands.mjs';
import { sdlcExactTraceabilityProvider } from './SdlcExactTraceabilityProvider.mjs';

const exactRef = { type: 'object', additionalProperties: false, required: ['namespace', 'logicalId', 'recordId', 'version'], properties: { namespace: { type: 'string', minLength: 1 }, logicalId: { type: 'string', minLength: 1 }, recordId: { type: 'string', minLength: 1 }, version: { type: 'integer', minimum: 1 } } };
const mappingSchema = { type: 'object', additionalProperties: false, required: ['subject', 'test', 'checkpoint'], properties: { subject: { type: 'object' }, test: { type: 'object' }, checkpoint: { type: 'object' }, observed: { type: 'object' } } };

export class TraceabilityMaterializationError extends Error {
  constructor(reasonCode, message) { super(message); this.name = 'TraceabilityMaterializationError'; this.code = `SDLC_TRACEABILITY_MATERIALIZATION_${reasonCode}`; this.reasonCode = reasonCode; }
}

export function createTraceabilityMaterializationCommands() {
  const [register, query] = createExactTraceabilityCommands();
  return [{
    apiVersion: 1,
    name: 'sdlc traceability materialize',
    command: 'sdlc traceability materialize',
    describe: 'Materialize or refresh one exact P7 traceability tuple without evaluating coverage or readiness',
    supportsCommandFile: true,
    inputSchema: { title: 'SDLC exact traceability materialization input', type: 'object', additionalProperties: false, required: ['mode', 'idempotencyKey', 'mapping'], properties: { mode: { type: 'string', enum: ['materialize', 'refresh'] }, idempotencyKey: { type: 'string', minLength: 1 }, mapping: mappingSchema, previousMapping: mappingSchema } },
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input, context) => materialize(input, context, register, query),
  }];
}

async function materialize(input, context, register, query) {
  const normalized = normalizeInput(input, context.namespace);
  const records = createExactTraceabilityRecordView(context.records, context.namespace);
  const currentVerdict = await sdlcExactTraceabilityProvider.validateMapping(normalized.mapping, records);
  if (currentVerdict.state !== 'mapped') throw fail(currentVerdict.state === 'stale' ? 'CURRENT_MAPPING_STALE' : 'CURRENT_MAPPING_INVALID', `The replacement mapping is not current and valid: ${currentVerdict.reasons.join(', ')}.`);
  const base = context;
  if (normalized.mode === 'materialize') {
    const result = await register.run({ idempotencyKey: normalized.idempotencyKey, mapping: normalized.mapping }, base);
    return Object.freeze({ status: result.status === 'registered' ? 'materialized' : 'rejected', persisted: result.persisted === true, authoritative: false, coverageEvaluated: false, readinessEvaluated: false, mapping: normalized.mapping, result });
  }
  const previous = await findPersistedMapping(normalized.previousMapping, records, context.namespace);
  const previousVerdict = await sdlcExactTraceabilityProvider.validateMapping(normalized.previousMapping, records);
  if (previousVerdict.state !== 'stale') throw fail('PREVIOUS_MAPPING_NOT_STALE', 'Refresh requires a persisted prior mapping that is stale under exact currentness rules.');
  if (traceabilityTupleKey(normalized.previousMapping) === traceabilityTupleKey(normalized.mapping)) throw fail('REFRESH_TUPLE_UNCHANGED', 'Refresh must provide a different exact tuple.');
  const result = await register.run({ idempotencyKey: normalized.idempotencyKey, mapping: normalized.mapping }, base);
  return Object.freeze({ status: result.status === 'registered' ? 'refreshed' : 'rejected', persisted: result.persisted === true, authoritative: false, coverageEvaluated: false, readinessEvaluated: false, previous: Object.freeze({ state: previousVerdict.state, reasons: previousVerdict.reasons, mapping: normalized.previousMapping, persistedRef: previous.ref }), mapping: normalized.mapping, result });
}

async function findPersistedMapping(previousMapping, records, namespace) {
  const identifier = previousMapping.subject.criterionId ?? previousMapping.subject.invariantId;
  const report = await sdlcExactTraceabilityProvider.traverse({ direction: 'forward', namespace, anchor: { kind: 'subject', requirement: previousMapping.subject.requirement, identifier } }, records);
  const found = report.mappings.find((entry) => traceabilityTupleKey(entry.payload) === traceabilityTupleKey(previousMapping));
  if (!found) throw fail('PREVIOUS_MAPPING_NOT_FOUND', 'The exact prior mapping is not persisted in the selected namespace.');
  return found;
}

function normalizeInput(input, namespace) {
  if (!isObject(input) || !['materialize', 'refresh'].includes(input.mode) || !nonEmpty(input.idempotencyKey) || !isObject(input.mapping) || (input.mode === 'refresh' && !isObject(input.previousMapping))) throw fail('INPUT_INVALID', 'Materialization requires mode, idempotency key, mapping, and a prior mapping for refresh.');
  const mapping = normalizeMapping(input.mapping, namespace);
  const previousMapping = input.mode === 'refresh' ? normalizeMapping(input.previousMapping, namespace) : undefined;
  return { mode: input.mode, idempotencyKey: input.idempotencyKey.trim(), mapping, ...(previousMapping ? { previousMapping } : {}) };
}

function normalizeMapping(mapping, namespace) {
  const refs = [mapping?.subject?.requirement, mapping?.test?.testCase, mapping?.checkpoint?.plannedCommit, ...['result', 'snapshot', 'evidence', 'review', 'completionDecision'].flatMap((name) => mapping?.observed?.[name] ? [mapping.observed[name]] : [])];
  if (!isObject(mapping) || refs.length < 3 || refs.some((ref) => !isObject(ref) || !nonEmpty(ref.namespace) || !nonEmpty(ref.logicalId) || !nonEmpty(ref.recordId) || !Number.isInteger(ref.version) || ref.version < 1 || (namespace && ref.namespace !== namespace))) throw fail('EXACT_REFERENCE_INVALID', 'Every materialized mapping reference must be exact and in the selected namespace.');
  return structuredClone(mapping);
}

function fail(reasonCode, message) { return new TraceabilityMaterializationError(reasonCode, message); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }