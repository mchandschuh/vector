import type { VdbCommandModule } from '../contracts/VdbCommandModule.js';

type PropertyType = 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object';
interface SchemaShape { required?: string[]; properties?: Record<string, PropertyType>; }

const shapes: Record<string, SchemaShape> = {
  add: { required: ['logicalType'], properties: { namespace: 'string', logicalId: 'string', logicalType: 'string', title: 'string', summary: 'string', content: 'string', payload: 'string', metadata: 'string', tags: 'array', 'record-kind': 'string' } },
  delete: { required: ['logicalId'], properties: { logicalId: 'string', hard: 'boolean', force: 'boolean' } },
  get: { required: ['logicalId'], properties: { logicalId: 'string', version: 'integer', recordId: 'string' } },
  history: { required: ['logicalId'], properties: { logicalId: 'string' } },
  init: { properties: { reset: 'boolean' } },
  list: { properties: { namespace: 'string', logicalType: 'string', limit: 'integer', offset: 'integer' } },
  restore: { required: ['logicalId'], properties: { logicalId: 'string' } },
  update: { required: ['logicalId'], properties: { logicalId: 'string', expectedVersion: 'integer', title: 'string', summary: 'string', content: 'string', payload: 'string', metadata: 'string', tags: 'array', changeReason: 'string' } },
  search: { required: ['query'], properties: { query: 'string', logicalType: 'string', tagsAny: 'array', tagsAll: 'array', limit: 'integer', mode: 'string', vectorSource: 'string' } },
  relate: { properties: { fromId: 'string', toId: 'string', type: 'string', category: 'string', reason: 'string', list: 'boolean', incoming: 'boolean', outgoing: 'boolean' } },
  relationships: { required: ['logicalId'], properties: { logicalId: 'string', includeLineage: 'boolean' } },
  explain: { required: ['logicalId'], properties: { logicalId: 'string', query: 'string', includeLineage: 'boolean' } },
  lineage: { required: ['logicalId'], properties: { logicalId: 'string', depth: 'integer', activeOnly: 'boolean' } },
  doctor: { properties: {} },
  export: { required: ['file'], properties: { namespace: 'string', file: 'string' } },
  import: { required: ['file'], properties: { file: 'string' } },
  'schema list': { properties: { namespace: 'string' } },
  'schema show': { required: ['logicalId'], properties: { logicalId: 'string' } },
  'schema register': { required: ['targetLogicalType', 'schema'], properties: { namespace: 'string', targetLogicalType: 'string', schema: 'string', logicalId: 'string', title: 'string', summary: 'string', content: 'string', schemaDialect: 'string', metadata: 'string' } },
  'schema validate': { required: ['data'], properties: { namespace: 'string', targetLogicalType: 'string', schemaLogicalId: 'string', data: 'string', assertValid: 'boolean' } },
  'schema history': { required: ['logicalId'], properties: { logicalId: 'string' } },
  'schema restore': { required: ['logicalId', 'version'], properties: { logicalId: 'string', version: 'integer' } },
  'namespace create': { required: ['name'], properties: { name: 'string', description: 'string' } },
  'namespace use': { required: ['name'], properties: { name: 'string' } },
  'namespace list': { properties: {} },
  'namespace delete': { required: ['name'], properties: { name: 'string', force: 'boolean' } },
  'command list': { properties: { prefix: 'string' } },
  'command schema': { required: ['name'], properties: { name: 'string' } },
  'command module list': { properties: {} },
  'temporal relationships': { required: ['consistency', 'includeIndeterminate', 'limit'], properties: { cursor: 'string', validAt: 'string', recordedAt: 'string', consistency: 'string', expectedWatermark: 'string', includeIndeterminate: 'boolean', limit: 'integer' } },
  'temporal relationship close': { required: ['segmentId'], properties: { segmentId: 'string', validTo: 'string', reason: 'string', correlationId: 'string' } },
  'temporal relationship supersede': { required: ['segmentId'], properties: { segmentId: 'string', replacementSourceRecordId: 'string', replacementTargetRecordId: 'string', reason: 'string', correlationId: 'string' } },
  'temporal relationship correct': { required: ['segmentId'], properties: { segmentId: 'string', ifRevision: 'string', validFrom: 'string', validTo: 'string', reason: 'string', correlationId: 'string' } },
  'temporal relationship dispute': { required: ['segmentId'], properties: { segmentId: 'string', reason: 'string', evidenceRef: 'string', correlationId: 'string' } },
  'temporal diff': { required: ['from', 'to', 'includeRelationships', 'limit'], properties: { from: 'string', to: 'string', includeRelationships: 'boolean', limit: 'integer' } },
  'temporal projection rebuild': { required: ['projectionName'], properties: { throughWatermark: 'string', projectionName: 'string' } },
  'temporal projection verify': { required: ['projectionName'], properties: { expectedWatermark: 'string', projectionName: 'string' } },
  'module install': { required: ['moduleId'], properties: { moduleId: 'string', expectedVersion: 'string' } },
  'module list': { properties: { namespace: 'string' } },
  'module show': { required: ['moduleId'], properties: { moduleId: 'string', namespace: 'string' } },
  'module validate': { required: ['moduleId'], properties: { moduleId: 'string', namespace: 'string' } },
  'module diagnose': { properties: { namespace: 'string' } },
};

const propertyDescriptions: Record<string, string> = {
  namespace: 'Optional namespace in which the command operates.',
  logicalId: 'Stable logical identifier of the target record.',
  logicalType: 'Logical type used to classify a record.',
  title: 'Human-readable title for the record or schema.',
  summary: 'Optional concise summary of the record or schema.',
  content: 'Primary textual content of the record or schema.',
  payload: 'JSON-encoded structured payload for the record.',
  metadata: 'JSON-encoded metadata associated with the record or schema.',
  tags: 'Optional labels used to classify and filter a record.',
  'record-kind': 'Record kind used to distinguish user and system records.',
  hard: 'Whether to permanently remove data instead of performing a soft deletion.',
  force: 'Whether to bypass the command’s protective confirmation requirement.',
  version: 'Version number of the record or schema to retrieve or restore.',
  reset: 'Whether initialization should drop and recreate stored data.',
  limit: 'Maximum number of results to return.',
  offset: 'Number of results to skip before returning results.',
  expectedVersion: 'Current record version required for an optimistic-concurrency update.',
  changeReason: 'Optional explanation of why a new record version is created.',
  query: 'Search or explanation query text.',
  tagsAny: 'Tags where at least one matching label qualifies a record.',
  tagsAll: 'Tags that must all be present for a record to qualify.',
  mode: 'Requested search mode.',
  fromId: 'Logical identifier of the relationship source record.',
  toId: 'Logical identifier of the relationship target record.',
  type: 'Command-specific type, such as a relationship type.',
  category: 'Command-specific category, such as a relationship category.',
  reason: 'Optional explanation for creating a relationship.',
  list: 'Whether to list relationships instead of creating one.',
  incoming: 'Whether to include incoming relationships.',
  outgoing: 'Whether to include outgoing relationships.',
  includeLineage: 'Whether to include system-managed lineage relationships.',
  depth: 'Maximum lineage traversal depth.',
  activeOnly: 'Whether lineage results should include only active versions.',
  targetLogicalType: 'Logical record type governed by or used to resolve a schema.',
  schema: 'JSON-encoded JSON Schema definition.',
  schemaDialect: 'Optional JSON Schema dialect identifier.',
  data: 'JSON-encoded data to validate against a schema.',
  schemaLogicalId: 'Logical identifier of the schema to use explicitly.',
  assertValid: 'Whether invalid validation results should cause command failure.',
  name: 'Name of the namespace or registered command.',
  description: 'Optional human-readable description of the namespace.',
  prefix: 'Optional command-name prefix used to filter listed commands.',
  validAt: 'RFC3339 valid-time cut for temporal reads.',
  recordedAt: 'RFC3339 recorded-time cut for historical temporal reads.',
  consistency: 'Requested temporal consistency policy.',
  expectedWatermark: 'Expected canonical source sequence for projection consistency checks.',
  includeIndeterminate: 'Whether to include separately labelled unknown-valid relationships.',
  segmentId: 'Exact temporal segment identifier.',
  validTo: 'RFC3339 valid-time end for close/correction actions.',
  correlationId: 'Optional correlation identifier for temporal lifecycle receipts.',
  replacementSourceRecordId: 'Replacement source exact record-version ID for supersede actions.',
  replacementTargetRecordId: 'Replacement target exact record-version ID for supersede actions.',
  ifRevision: 'Expected effective revision identifier for correction compare-and-set controls.',
  validFrom: 'RFC3339 valid-time start for correction actions.',
  evidenceRef: 'Exact evidence reference supplied for dispute context.',
  from: 'Declared source temporal scope or exact version reference.',
  to: 'Declared target temporal scope or exact version reference.',
  includeRelationships: 'Whether the temporal diff includes relationship rows.',
  throughWatermark: 'Optional canonical source-sequence upper bound for projection rebuild work.',
  projectionName: 'Projection name operated on by temporal projection commands.',
};

function property(name: string, type: PropertyType): Record<string, unknown> {
  const description = propertyDescriptions[name] ?? `Normalized ${name} command option.`;
  if (type === 'array') {
    return { type, description, items: { description: `${description} Each item is a single value in the input list.` } };
  }
  return { type, description };
}

/**
 * Schemas describe the normalized input returned by a command's parse method.
 * Unknown fields stay allowed for backward-compatible command evolution.
 */
export function builtinCommandInputSchema(name: string): Record<string, unknown> {
  if (name === 'search') {
    return {
      title: 'search normalized input', type: 'object', description: 'Normalized input accepted by the built-in search command.', required: ['query', 'mode'], additionalProperties: false,
      properties: {
        query: { type: 'string', minLength: 1, description: propertyDescriptions.query },
        namespace: { type: 'string', minLength: 1, description: propertyDescriptions.namespace },
        logicalType: { type: 'string', minLength: 1, description: propertyDescriptions.logicalType },
        tagsAny: { type: 'array', uniqueItems: true, items: { type: 'string', minLength: 1, description: 'Each tag is a non-empty label.' }, description: propertyDescriptions.tagsAny },
        tagsAll: { type: 'array', uniqueItems: true, items: { type: 'string', minLength: 1, description: 'Each tag is a non-empty label.' }, description: propertyDescriptions.tagsAll },
        limit: { type: 'integer', minimum: 1, maximum: 1000, description: propertyDescriptions.limit },
        mode: { type: 'string', enum: ['vector', 'keyword', 'hybrid'], description: propertyDescriptions.mode },
        vectorSource: { type: 'string', enum: ['automatic', 'current', 'prior'], description: 'Selected migration vector source.' },
      },
    };
  }
  const shape = shapes[name] ?? { properties: {} };
  return {
    title: `${name} normalized input`,
    type: 'object',
    description: `Normalized input accepted by the built-in ${name} command.`,
    required: shape.required ?? [],
    properties: Object.fromEntries(Object.entries(shape.properties ?? {}).map(([key, type]) => [key, property(key, type)])),
    additionalProperties: true,
  };
}

/** Apply runner-level capabilities to all bundled command modules. */
export function prepareBuiltinCommand(module: VdbCommandModule): VdbCommandModule {
  return {
    ...module,
    moduleSource: 'builtin',
    authorityClass: module.authorityClass ?? 'user',
    supportsCommandFile: true,
    inputSchema: module.inputSchema ?? builtinCommandInputSchema(module.name),
  };
}