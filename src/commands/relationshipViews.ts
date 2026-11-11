import type { Relationship, RelationshipCategory } from '../core/storage/RelationshipService.js';

export interface RelationshipView {
  relationshipId: string;
  relationshipType: string;
  category: RelationshipCategory;
  direction: 'incoming' | 'outgoing';
  counterpartRef: RelationshipReference;
  endpointVersions?: Relationship['endpointVersions'];
  definition?: RelationshipDefinitionProvenance;
  reason?: string;
  systemManaged: boolean;
  createdAt: string;
}

export interface RelationshipDefinitionProvenance {
  logicalId: string;
  recordId?: string;
  source?: string;
  moduleId?: string;
}

export interface RelationshipReference {
  namespace: string;
  type: 'record' | 'version';
  logicalId: string;
}

export interface RelationshipDetails {
  relationshipId: string;
  namespace: string;
  category: RelationshipCategory;
  relationshipType: string;
  fromRef: RelationshipReference;
  toRef: RelationshipReference;
  systemManaged: boolean;
  reason?: string;
  definition?: RelationshipDefinitionProvenance;
  createdAt: string;
}

export type GroupedRelationships = Record<RelationshipCategory, RelationshipView[]>;

export function relationshipDetails(relationship: Relationship): RelationshipDetails {
  return {
    relationshipId: relationship.relationshipId,
    namespace: relationship.namespace,
    category: relationship.category,
    relationshipType: relationship.relationshipType,
    fromRef: { namespace: relationship.namespace, type: relationship.fromRefType, logicalId: relationship.fromRefId },
    toRef: { namespace: relationship.namespace, type: relationship.toRefType, logicalId: relationship.toRefId },
    systemManaged: relationship.systemManaged,
    reason: relationship.reason,
    definition: relationship.definitionLogicalId ? {
      logicalId: relationship.definitionLogicalId,
      recordId: relationship.definitionRecordId,
      source: relationship.definitionSource,
      moduleId: relationship.moduleId,
    } : undefined,
    createdAt: relationship.createdAt,
  };
}

export function groupRelationships(logicalId: string, relationships: Relationship[], includeLineage: boolean): GroupedRelationships {
  const grouped: GroupedRelationships = { logical: [], evidentiary: [], lineage: [] };

  for (const relationship of relationships) {
    if (!includeLineage && relationship.category === 'lineage') continue;

    const outgoing = relationship.fromRefId === logicalId;
    grouped[relationship.category].push({
      relationshipId: relationship.relationshipId,
      relationshipType: outgoing ? relationship.relationshipType : relationship.inverseRelationshipType ?? relationship.relationshipType,
      category: relationship.category,
      direction: outgoing ? 'outgoing' : 'incoming',
      counterpartRef: {
        namespace: relationship.namespace,
        type: outgoing ? relationship.toRefType : relationship.fromRefType,
        logicalId: outgoing ? relationship.toRefId : relationship.fromRefId,
      },
      endpointVersions: relationship.endpointVersions,
      definition: relationship.definitionLogicalId ? {
        logicalId: relationship.definitionLogicalId,
        recordId: relationship.definitionRecordId,
        source: relationship.definitionSource,
        moduleId: relationship.moduleId,
      } : undefined,
      reason: relationship.reason,
      systemManaged: relationship.systemManaged,
      createdAt: relationship.createdAt,
    });
  }

  return grouped;
}