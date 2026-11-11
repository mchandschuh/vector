import { authorizeRelationshipMutation } from './lineagePolicy.js';
import { isEndpointTypePairAllowed, isLogicalTypeAllowed } from './relationshipDefinition.js';
import type { DomainViolation, DomainValidationTransaction, ProposedRelationship } from './validation.js';
import type { RelationshipContractValidator, ValidatedRelationshipInput } from './validators.js';
import { RelationshipContractError } from './domainErrors.js';

/** @deprecated Use RelationshipContractError. Retained for public compatibility. */
export class RelationshipContractValidationError extends RelationshipContractError {
  readonly violations: readonly DomainViolation[];
  constructor(violations: readonly DomainViolation[]) { super({ violations }); this.violations = violations; this.name = 'RelationshipContractValidationError'; }
}

/** Core-neutral, read-only policy validation of an already resolved candidate relationship. */
export class DefaultRelationshipContractValidator implements RelationshipContractValidator {
  async validateCreate(input: ValidatedRelationshipInput, context: DomainValidationTransaction): Promise<readonly DomainViolation[]> {
    const relationship = input.relationship; const definition = relationship.effectiveDefinition; const violations: DomainViolation[] = [];
    const violation = (code: string, message: string, details?: Record<string, unknown>, severity: 'error' | 'warning' = 'error'): void => { violations.push({ severity, code, message, details, ruleId: definition.cardinality?.ruleId ?? definition.required?.ruleId, ownerModuleId: definition.ownerModuleId, definitionNamespace: relationship.definitionSource.namespace, definitionLogicalId: definition.logicalId, definitionVersion: relationship.definitionSource.definitionVersion }); };
    const authorization = authorizeRelationshipMutation({ actor: input.actor ?? 'public', predicate: relationship.predicate, category: relationship.category, systemManaged: input.systemManaged ?? false, source: relationship.source, target: relationship.target });
    if (!authorization.allowed) violation(authorization.reason ?? 'RELATIONSHIP_UNAUTHORIZED', 'Relationship mutation is not authorized by protected lineage policy.');
    if (definition.ownerModuleId !== 'core') {
      const installation = await context.getModuleInstallation(relationship.definitionSource.namespace, definition.ownerModuleId);
      if (installation && (installation.status !== 'active' || installation.version !== definition.ownerModuleVersion)) violation('RELATIONSHIP_MODULE_UNAVAILABLE', 'The installed module that owns the resolved relationship definition is inactive or does not match its required version.');
    }
    if (relationship.category !== definition.category) violation('RELATIONSHIP_CATEGORY_MISMATCH', 'Relationship category does not match its resolved definition.');
    if (!isLogicalTypeAllowed(definition.source, relationship.sourceLogicalType)) violation('RELATIONSHIP_SOURCE_TYPE_INVALID', 'Source logical type is not allowed by the resolved definition.');
    if (!isLogicalTypeAllowed(definition.target, relationship.targetLogicalType)) violation('RELATIONSHIP_TARGET_TYPE_INVALID', 'Target logical type is not allowed by the resolved definition.');
    if (!isEndpointTypePairAllowed(definition.allowedEndpointPairs, relationship.sourceLogicalType, relationship.targetLogicalType)) violation('RELATIONSHIP_ENDPOINT_PAIR_INVALID', 'The source and target logical-type combination is not allowed by the resolved definition.');
    if (definition.storageMode && definition.storageMode !== 'direct') violation('RELATIONSHIP_STORAGE_MODE_UNSUPPORTED', 'Direct authoring is only allowed for direct relationship definitions.');
    if (relationship.source.namespace !== relationship.target.namespace && definition.crossNamespace !== 'allow' && !(definition.crossNamespace === 'inherit' && input.inheritedCrossNamespace === 'allow')) violation('RELATIONSHIP_CROSS_NAMESPACE_DENIED', 'Resolved definition does not permit this cross-namespace relationship.');
    const scope = relationship.source.namespace === relationship.target.namespace ? { kind: 'namespace' as const, namespace: relationship.source.namespace } : { kind: 'namespaces' as const, namespaces: [relationship.source.namespace, relationship.target.namespace] };
    const existing = await context.listRelationships({ scope, predicate: relationship.predicate, source: { ref: relationship.source, match: 'version' }, target: { ref: relationship.target, match: 'version' } });
    if (existing.length) violation('RELATIONSHIP_DUPLICATE', 'An identical relationship already exists.');
    if (definition.cardinality?.source === 'one') { const rows = await context.listRelationships({ scope, predicate: relationship.predicate, source: { ref: relationship.source, match: 'logical' } }); if (rows.length) violation('RELATIONSHIP_SOURCE_CARDINALITY', 'Source cardinality permits only one matching relationship.'); }
    if (definition.cardinality?.target === 'one') { const rows = await context.listRelationships({ scope, predicate: relationship.predicate, target: { ref: relationship.target, match: 'logical' } }); if (rows.length) violation('RELATIONSHIP_TARGET_CARDINALITY', 'Target cardinality permits only one matching relationship.'); }
    if (definition.acyclic) {
      const cycle = await introducesCycle(context, relationship);
      if (cycle === 'budget-exhausted') violation('RELATIONSHIP_CYCLE_CHECK_BUDGET_EXHAUSTED', 'Cycle validation exceeded its bounded relationship-read budget.');
      else if (cycle) violation('RELATIONSHIP_CYCLE_DETECTED', 'Candidate relationship introduces a predicate cycle.');
    }
    if (definition.required) { const required = definition.required; const ref = required.direction === 'source' ? relationship.source : relationship.target; const rows = await context.listRelationships({ scope: { kind: 'namespace', namespace: ref.namespace }, predicate: required.predicate ?? relationship.predicate, [required.direction]: { ref, match: 'logical' } }); if (!rows.length) violation('RELATIONSHIP_REQUIRED_MISSING', 'Required relationship is absent.', undefined, required.enforcement); }
    return violations;
  }
}
const CYCLE_EDGE_BUDGET = 1_000;
async function introducesCycle(context: DomainValidationTransaction, candidate: ProposedRelationship): Promise<boolean | 'budget-exhausted'> {
  const rows = await context.listRelationships({ scope: { kind: 'namespace', namespace: candidate.source.namespace }, predicate: candidate.predicate, limit: CYCLE_EDGE_BUDGET + 1 });
  if (rows.length > CYCLE_EDGE_BUDGET) return 'budget-exhausted';
  const graph = new Map<string, string[]>();
  for (const row of rows) graph.set(row.fromRefId, [...(graph.get(row.fromRefId) ?? []), row.toRefId]);
  const seen = new Set<string>([candidate.target.logicalId]); const pending = [...(graph.get(candidate.target.logicalId) ?? [])];
  while (pending.length) {
    const current = pending.pop()!;
    if (current === candidate.source.logicalId) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    pending.push(...(graph.get(current) ?? []));
  }
  return false;
}
