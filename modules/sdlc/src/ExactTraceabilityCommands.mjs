import { sdlcExactTraceabilityProvider } from './SdlcExactTraceabilityProvider.mjs';

const mappingSchema = { type: 'object', additionalProperties: false, required: ['subject', 'test', 'checkpoint'], properties: { subject: { type: 'object' }, test: { type: 'object' }, checkpoint: { type: 'object' }, observed: { type: 'object' } } };

/** Public P7-02 façade. It writes immutable mapping records through the generic plan API only. */
export function createExactTraceabilityCommands() {
  return [
    {
      apiVersion: 1, name: 'sdlc traceability register', command: 'sdlc traceability register', describe: 'Register one immutable exact criterion or invariant traceability mapping', supportsCommandFile: true,
      inputSchema: { title: 'SDLC exact traceability registration input', type: 'object', additionalProperties: false, required: ['idempotencyKey', 'mapping'], properties: { idempotencyKey: { type: 'string', minLength: 1 }, allocation: { type: 'boolean', description: 'Rejected because upstream owners, not this Phase 07 mapping command, allocate criterion identities.' }, mapping: mappingSchema } },
      builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }), parse: (argv) => JSON.parse(String(argv.input)),
      run: async (input, context) => {
        if (input.allocation === true) return { status: 'rejected', persisted: false, reasons: ['CRITERION_ALLOCATION_NOT_AUTHORIZED'] };
        const records = createExactTraceabilityRecordView(context.records, context.namespace);
        const verdict = await sdlcExactTraceabilityProvider.validateMapping(input.mapping, records);
        if (verdict.state !== 'mapped') return { status: 'rejected', persisted: false, reasons: verdict.reasons, refs: verdict.refs };
        const existing = await sdlcExactTraceabilityProvider.traverse({ namespace: context.namespace, anchor: { kind: 'subject', requirement: input.mapping.subject.requirement, identifier: input.mapping.subject.criterionId ?? input.mapping.subject.invariantId } }, records);
        if (existing.mappings.some((entry) => tupleKey(entry.payload) === tupleKey(input.mapping))) return { status: 'rejected', persisted: false, reasons: ['TRACEABILITY_MAPPING_CONFLICT'] };
        const logicalId = sdlcExactTraceabilityProvider.mappingLogicalId(input.mapping);
        const operation = { op: 'create-record', ref: 'traceability-map', input: { namespace: context.namespace, logicalType: 'traceability-map', logicalId, title: `Traceability ${input.mapping.subject.criterionId ?? input.mapping.subject.invariantId}`, payload: input.mapping } };
        if (context.dryRun) return { status: 'registered', persisted: false, dryRun: true, mapping: operation.input };
        const receipt = await context.mutationPlans.execute({ idempotency: { namespace: context.namespace, sourceAuthority: 'sdlc-exact-traceability', key: input.idempotencyKey }, operations: [operation] });
        return { status: 'registered', persisted: true, logicalId, receipt };
      },
    },
    {
      apiVersion: 1, name: 'sdlc traceability query', command: 'sdlc traceability query', describe: 'Traverse immutable exact traceability mappings in either direction', supportsCommandFile: true,
      inputSchema: { title: 'SDLC exact traceability query input', type: 'object', additionalProperties: false, properties: { direction: { type: 'string', enum: ['forward', 'reverse'] }, anchor: { type: 'object' } } },
      builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }), parse: (argv) => JSON.parse(String(argv.input)),
      run: async (input, context) => sdlcExactTraceabilityProvider.traverse({ ...input, namespace: context.namespace }, createExactTraceabilityRecordView(context.records, context.namespace)),
    },
  ];
}

export function createExactTraceabilityRecordView(records, namespace) {
  const exact = async (ref) => {
    try { const history = await records.getHistory(ref.logicalId, ref.namespace); const row = history.find((value) => value.recordId === ref.recordId && value.version === ref.version); return row ? decorate(row) : null; } catch { return null; }
  };
  return {
    getExact: exact,
    getCurrent: async (logicalId, scopedNamespace) => {
      try { const history = await records.getHistory(logicalId, scopedNamespace); const row = history.find((value) => value.isCurrent); return row ? decorate(row) : null; } catch { return null; }
    },
    listMaps: async (scopedNamespace) => {
      const listed = await records.list({ namespace: scopedNamespace ?? namespace, logicalType: 'traceability-map', limit: 1000 });
      const maps = await Promise.all(listed.records.map(async (record) => {
        const history = await records.getHistory(record.logicalId, scopedNamespace ?? namespace); const row = history.find((value) => value.isCurrent); return row ? decorate(row) : null;
      }));
      return maps.filter(Boolean);
    },
  };
}
function decorate(record) { return Object.freeze({ ref: Object.freeze({ namespace: record.namespace, logicalId: record.logicalId, recordId: record.recordId, version: record.version }), logicalType: record.logicalType, payload: record.payload ?? {} }); }
export function traceabilityTupleKey(mapping) { return JSON.stringify([refKey(mapping?.subject?.requirement), mapping?.subject?.criterionId ?? mapping?.subject?.invariantId, refKey(mapping?.test?.testCase), mapping?.test?.stepId, refKey(mapping?.checkpoint?.plannedCommit), mapping?.checkpoint?.id]); }
function tupleKey(mapping) { return traceabilityTupleKey(mapping); }
export function traceabilityRefKey(ref) { return ref && typeof ref === 'object' ? [ref.namespace, ref.logicalId, ref.recordId, ref.version] : null; }
function refKey(ref) { return traceabilityRefKey(ref); }