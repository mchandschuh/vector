import { createHash } from 'node:crypto';

const hash = (value) => createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex');
const secretLike = /(?:password|secret|token|api[_-]?key)\s*[=:]/iu;
const safeText = (label, value) => { if (secretLike.test(value)) throw new Error(`${label} must not contain secret-bearing arguments or values.`); return value; };
const missing = (error) => error && typeof error === 'object' && error.code === 'NOT_FOUND';
const getOrCreate = async (records, namespace, logicalId, create, expectedType, matches) => {
  try { const existing = await records.get(logicalId, namespace); if (existing.logicalType !== expectedType || !matches(existing.payload)) return { status: 'conflict', record: { logicalId } }; return { status: 'reused', record: { logicalId: existing.logicalId, recordId: existing.recordId } }; }
  catch (error) { if (!missing(error)) throw error; const created = await records.create(create); return { status: 'created', record: { logicalId: created.logicalId, recordId: created.recordId } }; }
};

const schema = { title: 'SDLC run ingest normalized input', type: 'object', additionalProperties: false, required: ['kind', 'sourceAuthority', 'idempotencyKey', 'command'], properties: {
  kind: { type: 'string', minLength: 1 }, sourceAuthority: { type: 'object', additionalProperties: false, required: ['system', 'externalId'], properties: { system: { type: 'string', minLength: 1 }, externalId: { type: 'string', minLength: 1 }, canonicalUrl: { type: 'string' } } }, idempotencyKey: { type: 'string', minLength: 1 }, command: { type: 'string', minLength: 1 }, tool: { type: 'string', minLength: 1 }, invokedAt: { type: 'string', format: 'date-time' }, actorKind: { type: 'string', enum: ['human', 'agent', 'service', 'system'] }, actorId: { type: 'string', minLength: 1 }, result: { type: 'object', additionalProperties: false, required: ['outcome', 'summary', 'coverage', 'artifact'], properties: { outcome: { type: 'string', enum: ['passed', 'failed', 'cancelled', 'inconclusive', 'unsupported'] }, summary: { type: 'string', minLength: 1 }, coverage: { type: 'string', enum: ['complete', 'partial', 'unknown'] }, exitCode: { type: 'integer' }, artifact: { type: 'object', additionalProperties: false, required: ['availability'], properties: { availability: { type: 'string', enum: ['available', 'expired', 'deleted', 'unavailable'] }, locator: { type: 'string' }, digest: { type: 'object' } } } } }
} };

export function createRunIngestionCommands() {
  return [{ apiVersion: 1, name: 'sdlc run ingest', command: 'sdlc run ingest', describe: 'Ingest normalized local or CI run/result observations', supportsCommandFile: true, inputSchema: schema,
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true, description: 'JSON normalized run ingestion document' }), parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input, context) => {
      safeText('command', input.command); if (input.result) safeText('result summary', input.result.summary);
      const authority = input.sourceAuthority; const runLogicalId = `execution_run_${hash([authority.system, authority.externalId, input.idempotencyKey])}`;
      const runPayload = { kind: input.kind, sourceAuthority: authority, idempotencyKey: input.idempotencyKey, invokedAt: input.invokedAt ?? context.clock.now(), runner: { kind: input.actorKind ?? 'service', id: input.actorId ?? authority.externalId }, command: input.command, ...(input.tool ? { tool: input.tool } : {}), completeness: 'complete' };
      if (context.dryRun) return { status: 'ingested', persisted: false, dryRun: true, run: { logicalId: runLogicalId }, result: input.result ? { logicalId: `execution_result_${hash([runLogicalId, input.result])}` } : undefined };
      const run = await getOrCreate(context.records, context.namespace, runLogicalId, { namespace: context.namespace, logicalType: 'execution-run', logicalId: runLogicalId, title: `${input.kind} run ${input.idempotencyKey}`, payload: runPayload }, 'execution-run', (payload) => payload?.kind === input.kind && payload?.idempotencyKey === input.idempotencyKey && payload?.sourceAuthority?.system === authority.system && payload?.sourceAuthority?.externalId === authority.externalId);
      if (run.status === 'conflict' || !input.result) return { status: run.status === 'conflict' ? 'conflict' : 'ingested', persisted: run.status === 'created', run };
      const resultLogicalId = `execution_result_${hash([runLogicalId, input.result])}`; const resultPayload = { ...input.result, observedAt: context.clock.now() };
      const result = await getOrCreate(context.records, context.namespace, resultLogicalId, { namespace: context.namespace, logicalType: 'execution-result', logicalId: resultLogicalId, title: `${input.kind} result ${input.result.outcome}`, payload: resultPayload }, 'execution-result', (payload) => payload?.outcome === input.result.outcome && payload?.summary === input.result.summary && payload?.coverage === input.result.coverage);
      return { status: result.status === 'conflict' ? 'conflict' : 'ingested', persisted: run.status === 'created' || result.status === 'created', run, result };
    } }];
}