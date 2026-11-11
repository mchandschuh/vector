import { createHash } from 'node:crypto';

import { aggregateError, verifyExactReference } from './AggregateValidation.mjs';

const exactRefSchema = {
  type: 'object', additionalProperties: false, required: ['namespace', 'logicalId', 'recordId', 'version'], description: 'Exact immutable feature record version.',
  properties: {
    namespace: { type: 'string', minLength: 1, description: 'Namespace containing the feature version.' },
    logicalId: { type: 'string', minLength: 1, description: 'Stable feature logical identity.' },
    recordId: { type: 'string', minLength: 1, description: 'Immutable feature version identity.' },
    version: { type: 'integer', minimum: 1, description: 'Positive feature version.' },
  },
};

export const featureContextCommandSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema', title: 'SDLC feature context command input', description: 'Closed bounded read-only feature context request.', type: 'object', additionalProperties: false,
  required: ['featureRef'], properties: {
    featureRef: exactRefSchema,
    maxDepth: { type: 'integer', minimum: 0, maximum: 4, description: 'Maximum relationship depth to include.' },
    maxNodes: { type: 'integer', minimum: 1, maximum: 100, description: 'Maximum related record nodes to include.' },
    maxPaths: { type: 'integer', minimum: 1, maximum: 100, description: 'Maximum relationship paths to include.' },
  },
  examples: [{ featureRef: { namespace: 'team', logicalId: 'feature.portal', recordId: 'feature-v1', version: 1 }, maxDepth: 1, maxNodes: 20, maxPaths: 20 }],
  'x-negativeExamples': [{ name: 'partial-reference', data: { featureRef: { namespace: 'team', logicalId: 'feature.portal' } }, reason: 'Feature context requires an exact immutable reference.' }],
};

export function createFeatureContextCommands() {
  return [{
    apiVersion: 1, name: 'sdlc feature context', command: 'sdlc feature context', describe: 'Read bounded exact feature context without mutation or authority effects', supportsCommandFile: true, inputSchema: featureContextCommandSchema,
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true, description: 'Bounded feature context JSON request' }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input, context) => {
      try {
        const feature = await exactCurrent(context.records, input.featureRef, context.namespace, 'feature', '/featureRef');
        const bounds = { maxDepth: input.maxDepth ?? 1, maxNodes: input.maxNodes ?? 20, maxPaths: input.maxPaths ?? 20 };
        const relationships = await boundedRelationships(context, feature, bounds);
        const projection = redact({ status: 'compiled', authoritative: false, persistent: false, feature: exactRef(feature), lifecycle: feature.payload?.status ?? 'unknown', featurePayload: feature.payload ?? {}, relationships: relationships.items, omissions: relationships.omissions, bounds, freshness: { featureCurrent: true, readAt: context.clock?.now?.() ?? undefined }, redactions: ['secret-like keys and values are excluded'], nextActions: [] });
        return Object.freeze({ ...projection, contextDigest: digest(projection) });
      } catch (error) { throw aggregateError(error); }
    },
  }];
}

async function exactCurrent(records, ref, namespace, logicalType, path) {
  await verifyExactReference(records, ref, { namespace, expectedType: logicalType, path });
  const history = await records.getHistory(ref.logicalId, ref.namespace); const current = history.find((entry) => entry.recordId === ref.recordId && entry.version === ref.version && entry.isCurrent);
  if (!current) throw new Error('Feature context exact read became stale.');
  return current;
}
async function boundedRelationships(context, feature, bounds) {
  if (!context.relationships || typeof context.relationships.listByRecord !== 'function') return { items: [], omissions: [{ code: 'RELATIONSHIPS_UNAVAILABLE', path: '/relationships' }] };
  const edges = await context.relationships.listByRecord(feature.logicalId, feature.namespace); const selected = edges.filter((edge) => edge.fromLogicalId === feature.logicalId || edge.toLogicalId === feature.logicalId).sort((a, b) => `${a.relationshipType}:${a.fromLogicalId}:${a.toLogicalId}`.localeCompare(`${b.relationshipType}:${b.fromLogicalId}:${b.toLogicalId}`));
  const omissions = []; if (selected.length > bounds.maxPaths) omissions.push({ code: 'PATH_BOUND', path: '/relationships', omitted: selected.length - bounds.maxPaths });
  const items = [];
  for (const edge of selected.slice(0, bounds.maxPaths)) {
    if (items.length >= bounds.maxNodes) { omissions.push({ code: 'NODE_BOUND', path: '/relationships' }); break; }
    const source = edge.fromLogicalId === feature.logicalId ? exactRef(feature) : await endpointRef(context.records, edge.fromLogicalId, edge.fromRecordId, feature.namespace);
    const target = edge.toLogicalId === feature.logicalId ? exactRef(feature) : await endpointRef(context.records, edge.toLogicalId, edge.toRecordId, feature.namespace);
    if (!source || !target) { omissions.push({ code: 'ENDPOINT_UNRESOLVED', path: '/relationships', relationshipId: edge.relationshipId }); continue; }
    items.push({ relationshipId: edge.relationshipId, predicate: edge.relationshipType, category: edge.category, source, target, freshness: edge.endpointVersions ?? undefined });
  }
  return { items, omissions };
}
async function endpointRef(records, logicalId, recordId, namespace) { if (!logicalId || !recordId) return undefined; const history = await records.getHistory(logicalId, namespace); const record = history.find((entry) => entry.recordId === recordId); return record ? exactRef(record) : undefined; }
function exactRef(record) { return { namespace: record.namespace, logicalId: record.logicalId, recordId: record.recordId, version: record.version }; }
function redact(value) { if (Array.isArray(value)) return value.map(redact); if (!value || typeof value !== 'object') return value; return Object.fromEntries(Object.entries(value).filter(([key]) => !/(password|secret|token|api[_-]?key|credential|authorization)/iu.test(key)).map(([key, child]) => [key, typeof child === 'string' && /(?:password|secret|token|api[_-]?key|credential|authorization)/iu.test(child) ? '[REDACTED]' : redact(child)])); }
function digest(value) { return `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`; }
function canonical(value) { if (value === null || typeof value !== 'object') return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`; }