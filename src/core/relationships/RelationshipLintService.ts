import type { StorageProvider } from '../contracts/StorageProvider.js';
import type { RelationshipCategory } from './relationshipDefinition.js';
import { isEndpointTypePairAllowed, isLogicalTypeAllowed, type RelationshipTypeDefinition } from './relationshipDefinition.js';

export const RELATIONSHIP_LINT_CODES = [
  'UNREGISTERED_PREDICATE',
  'LEGACY_ENDPOINT_UNRESOLVED',
  'GENERIC_RELATIONSHIP_LINT',
  'RELATIONSHIP_POLICY_PROVENANCE_INVALID',
  'REQUIRED_RELATIONSHIP_MISSING',
] as const;
export type RelationshipLintCode = (typeof RELATIONSHIP_LINT_CODES)[number];

export interface RelationshipLintFinding {
  readonly code: RelationshipLintCode;
  readonly severity: 'warning' | 'info';
  readonly relationshipId?: string;
  readonly recordLogicalId?: string;
  readonly message: string;
  readonly details: Readonly<Record<string, unknown>>;
}

export interface RelationshipLintReport { readonly namespace: string; readonly findings: readonly RelationshipLintFinding[]; }

export interface RelationshipLintEdge {
  readonly relationshipId: string;
  readonly category: RelationshipCategory;
  readonly predicate: string;
  readonly sourceLogicalId?: string;
  readonly targetLogicalId?: string;
  readonly sourceLogicalType?: string;
  readonly targetLogicalType?: string;
  readonly endpointResolution?: string;
  readonly definitionLogicalId?: string;
  readonly definitionSource?: string;
}

export interface RelationshipLintRecord { readonly logicalId: string; readonly logicalType: string; }
export interface RelationshipLintRepository {
  listEdges(namespace: string): Promise<readonly RelationshipLintEdge[]>;
  listActiveDefinitions(namespace: string): Promise<readonly RelationshipTypeDefinition[]>;
  listCurrentRecords(namespace: string): Promise<readonly RelationshipLintRecord[]>;
}

/** Read-only generic relationship health analysis. Findings never create, replace, or infer edges. */
export class RelationshipLintService {
  constructor(private readonly repository: RelationshipLintRepository) {}

  async lint(namespace: string): Promise<RelationshipLintReport> {
    const [edges, definitions, records] = await Promise.all([
      this.repository.listEdges(namespace), this.repository.listActiveDefinitions(namespace), this.repository.listCurrentRecords(namespace),
    ]);
    const exact = definitions.filter((definition) => definition.isDefault !== true && definition.predicate);
    const findings: RelationshipLintFinding[] = [];
    for (const edge of edges) {
      const registered = exact.find((definition) => definition.predicate === edge.predicate && definition.category === edge.category);
      if (!registered) findings.push(finding('UNREGISTERED_PREDICATE', 'info', edge, `Predicate '${edge.predicate}' has no active exact policy.`, { predicate: edge.predicate, category: edge.category }));
      if (edge.endpointResolution !== 'resolved') findings.push(finding('LEGACY_ENDPOINT_UNRESOLVED', 'warning', edge, 'Relationship endpoint provenance is unresolved legacy data.', { endpointResolution: edge.endpointResolution ?? null }));
      if (edge.definitionLogicalId && (!registered || registered.logicalId !== edge.definitionLogicalId)) findings.push(finding('RELATIONSHIP_POLICY_PROVENANCE_INVALID', 'warning', edge, 'Captured relationship policy provenance is not the active exact policy.', { capturedDefinitionLogicalId: edge.definitionLogicalId, activeDefinitionLogicalId: registered?.logicalId ?? null, definitionSource: edge.definitionSource ?? null }));
      if ((edge.predicate === 'related' || edge.predicate === 'relatedTo') && edge.sourceLogicalType && edge.targetLogicalType) {
        const candidates = exact.filter((definition) => definition.predicate !== edge.predicate && definition.category === edge.category && isLogicalTypeAllowed(definition.source, edge.sourceLogicalType!) && isLogicalTypeAllowed(definition.target, edge.targetLogicalType!) && isEndpointTypePairAllowed(definition.allowedEndpointPairs, edge.sourceLogicalType!, edge.targetLogicalType!));
        if (candidates.length) findings.push(finding('GENERIC_RELATIONSHIP_LINT', 'warning', edge, 'Generic relationship has active, endpoint-compatible specific policy alternatives.', { suggestedPredicates: candidates.map((candidate) => candidate.predicate).sort() }));
      }
    }
    for (const definition of exact) {
      const rule = definition.required;
      if (!rule || rule.enforcement !== 'warning') continue;
      const predicate = rule.predicate ?? definition.predicate!;
      const governedTypes = rule.direction === 'source' ? definition.source?.allowedLogicalTypes : definition.target?.allowedLogicalTypes;
      for (const record of records.filter((candidate) => governedTypes === undefined || governedTypes.includes(candidate.logicalType))) {
        const satisfied = edges.some((edge) => rule.direction === 'source'
          ? edge.sourceLogicalId === record.logicalId && edge.predicate === predicate && (!rule.counterpart || (edge.targetLogicalType !== undefined && isLogicalTypeAllowed(rule.counterpart, edge.targetLogicalType)))
          : edge.targetLogicalId === record.logicalId && edge.predicate === predicate && (!rule.counterpart || (edge.sourceLogicalType !== undefined && isLogicalTypeAllowed(rule.counterpart, edge.sourceLogicalType))));
        if (!satisfied) findings.push({ code: 'REQUIRED_RELATIONSHIP_MISSING', severity: 'warning', recordLogicalId: record.logicalId, message: `Required ${rule.direction} relationship '${predicate}' is missing.`, details: { ruleId: rule.ruleId, predicate, direction: rule.direction, lifecycleGate: rule.lifecycleGate ?? null, definitionLogicalId: definition.logicalId } });
      }
    }
    return { namespace, findings };
  }
}

function finding(code: Exclude<RelationshipLintCode, 'REQUIRED_RELATIONSHIP_MISSING'>, severity: 'warning' | 'info', edge: RelationshipLintEdge, message: string, details: Record<string, unknown>): RelationshipLintFinding {
  return { code, severity, relationshipId: edge.relationshipId, message, details };
}

/** PostgreSQL projection adapter. The service itself depends only on the read repository. */
export class PostgresRelationshipLintRepository implements RelationshipLintRepository {
  constructor(private readonly storage: StorageProvider) {}
  async listEdges(namespace: string): Promise<readonly RelationshipLintEdge[]> {
    return this.storage.query<RelationshipLintEdge>(`SELECT r.relationship_id AS "relationshipId", r.category, r.relationship_type AS predicate, r.from_logical_id AS "sourceLogicalId", r.to_logical_id AS "targetLogicalId", source.logical_type AS "sourceLogicalType", target.logical_type AS "targetLogicalType", r.endpoint_resolution AS "endpointResolution", r.definition_logical_id AS "definitionLogicalId", r.definition_source AS "definitionSource" FROM relationships r LEFT JOIN logical_records source ON source.namespace = r.namespace AND source.logical_id = r.from_logical_id LEFT JOIN logical_records target ON target.namespace = r.namespace AND target.logical_id = r.to_logical_id WHERE r.namespace = $1`, [namespace]);
  }
  async listActiveDefinitions(namespace: string): Promise<readonly RelationshipTypeDefinition[]> {
    const rows = await this.storage.query<{ policy: RelationshipTypeDefinition }>('SELECT policy FROM active_relationship_definitions WHERE namespace = $1', [namespace]);
    return rows.map((row) => row.policy);
  }
  async listCurrentRecords(namespace: string): Promise<readonly RelationshipLintRecord[]> {
    return this.storage.query<RelationshipLintRecord>('SELECT logical_id AS "logicalId", logical_type AS "logicalType" FROM logical_records WHERE namespace = $1', [namespace]);
  }
}