/** Core lifecycle/authority classification; domain meaning belongs to semanticFamily. */
import { isModuleId, isPredicateKey, isStableIdentifier, type DefinitionLogicalId, type ModuleId, type PredicateKey } from '../contracts/stableIds.js';
import { normalizeDependencySelectors, type DependencySelectors } from '../temporal/dependencySelectors.js';
export const RELATIONSHIP_CATEGORIES = ['logical', 'evidentiary', 'lineage'] as const;
export type RelationshipCategory = (typeof RELATIONSHIP_CATEGORIES)[number];

/** Reserved core lineage vocabulary. Modules and public writers cannot author either predicate. */
export const PROTECTED_LINEAGE_PREDICATE = 'revisionOf';
export const PROTECTED_LINEAGE_INVERSE_PREDICATE = 'hasRevision';

/** Policy source selection is deterministic: exact predicate, namespace default, then core default. */
export const RELATIONSHIP_DEFINITION_SOURCE_KINDS = [
  'namespace-exact',
  'namespace-default',
  'core-default',
] as const;
export type RelationshipDefinitionSourceKind = (typeof RELATIONSHIP_DEFINITION_SOURCE_KINDS)[number];

/** A cardinality side constrains the number of matching predicate edges for one endpoint. */
export const RELATIONSHIP_CARDINALITIES = ['one', 'many'] as const;
export type RelationshipCardinality = (typeof RELATIONSHIP_CARDINALITIES)[number];

/** Omitted sides are unconstrained; `one` limits that side to one matching edge. */
export interface CardinalityRule {
  /** Stable identifier used by cardinality violation/audit evidence. */
  readonly ruleId: string;
  readonly source?: RelationshipCardinality;
  readonly target?: RelationshipCardinality;
}

/** Required-link absence is either blocking now or surfaced as a non-blocking audit finding. */
export const REQUIRED_RELATIONSHIP_ENFORCEMENTS = ['error', 'warning'] as const;
export type RequiredRelationshipEnforcement = (typeof REQUIRED_RELATIONSHIP_ENFORCEMENTS)[number];

export interface RequiredRelationshipRule {
  /** Stable, owner-defined rule identity used in validation/audit output. */
  readonly ruleId: string;
  /** Whether the governed record must have an outgoing or incoming matching edge. */
  readonly direction: 'source' | 'target';
  /** Defaults to this definition's predicate; permits an explicitly required companion predicate. */
  readonly predicate?: string;
  /** Optional logical-type condition for the opposite endpoint of the required edge. */
  readonly counterpart?: EndpointTypeRule;
  readonly enforcement: RequiredRelationshipEnforcement;
  /** Optional lifecycle gate that may promote a warning in a later phase. */
  readonly lifecycleGate?: string;
}

/** Physical relationship representation selected by policy rather than command behavior. */
export const RELATIONSHIP_STORAGE_MODES = ['direct', 'asserted', 'materialized'] as const;
export type RelationshipStorageMode = (typeof RELATIONSHIP_STORAGE_MODES)[number];

/** Definition-level cross-namespace posture; authorization is a later concern. */
export const CROSS_NAMESPACE_POLICIES = ['allow', 'deny', 'inherit'] as const;
export type CrossNamespacePolicy = (typeof CROSS_NAMESPACE_POLICIES)[number];

/** Declared version-transition behavior; automatic carry-forward is intentionally deferred. */
export const CARRY_POLICIES = ['always', 'untilInvalidated', 'revalidate', 'recompute', 'never'] as const;
export type CarryPolicy = (typeof CARRY_POLICIES)[number];

/** Omitted allow-list is intentionally permissive. */
export interface EndpointTypeRule {
  readonly allowedLogicalTypes?: readonly string[];
}

/** Optional exact source/target logical-type combination allowed by a relationship policy. */
export interface EndpointTypePair {
  readonly sourceLogicalType: string;
  readonly targetLogicalType: string;
}

/**
 * Ownership/version provenance for the selected active definition. This describes a
 * policy record, not a module executable identity.
 */
export interface RelationshipDefinitionSource {
  readonly kind: RelationshipDefinitionSourceKind;
  readonly namespace: string;
  readonly definitionLogicalId: DefinitionLogicalId;
  readonly definitionVersion: number;
  readonly moduleId: ModuleId;
  readonly moduleVersion: string;
}

/**
 * Core-neutral active relationship policy. Later slices add cardinality, required,
 * storage, cross-namespace, and carry controls without changing resolution identity.
 */
export interface RelationshipTypeDefinition {
  readonly logicalId: DefinitionLogicalId;
  /** Undefined is permitted only for the definition's namespace/default fallback. */
  readonly predicate?: PredicateKey;
  readonly isDefault?: boolean;
  readonly category: RelationshipCategory;
  /** Opaque module-owned identifier; core never enumerates domain semantic families. */
  readonly semanticFamily?: string;
  readonly source?: EndpointTypeRule;
  readonly target?: EndpointTypeRule;
  /** Optional exact endpoint combinations; omission permits every combination within the endpoint rules. */
  readonly allowedEndpointPairs?: readonly EndpointTypePair[];
  readonly inversePredicate?: string;
  readonly cardinality?: CardinalityRule;
  readonly acyclic?: boolean;
  readonly required?: RequiredRelationshipRule;
  readonly storageMode?: RelationshipStorageMode;
  /** Only core/system policy may declare a system-managed relationship type. */
  readonly systemManaged?: boolean;
  readonly crossNamespace?: CrossNamespacePolicy;
  readonly carryPolicy?: CarryPolicy;
  /** Optional exact JSON Pointer dependencies used by generic temporal carry evaluation. */
  readonly dependencySelectors?: DependencySelectors;
  readonly ownerModuleId: ModuleId;
  readonly ownerModuleVersion: string;
}

export function isRelationshipCategory(value: unknown): value is RelationshipCategory {
  return typeof value === 'string' && (RELATIONSHIP_CATEGORIES as readonly string[]).includes(value);
}

export function isRelationshipDefinitionSourceKind(value: unknown): value is RelationshipDefinitionSourceKind {
  return typeof value === 'string' && (RELATIONSHIP_DEFINITION_SOURCE_KINDS as readonly string[]).includes(value);
}

export function isRelationshipCardinality(value: unknown): value is RelationshipCardinality {
  return typeof value === 'string' && (RELATIONSHIP_CARDINALITIES as readonly string[]).includes(value);
}

export function isRequiredRelationshipEnforcement(value: unknown): value is RequiredRelationshipEnforcement {
  return typeof value === 'string' && (REQUIRED_RELATIONSHIP_ENFORCEMENTS as readonly string[]).includes(value);
}

export function isRelationshipStorageMode(value: unknown): value is RelationshipStorageMode {
  return typeof value === 'string' && (RELATIONSHIP_STORAGE_MODES as readonly string[]).includes(value);
}

export function isCrossNamespacePolicy(value: unknown): value is CrossNamespacePolicy {
  return typeof value === 'string' && (CROSS_NAMESPACE_POLICIES as readonly string[]).includes(value);
}

export function isCarryPolicy(value: unknown): value is CarryPolicy {
  return typeof value === 'string' && (CARRY_POLICIES as readonly string[]).includes(value);
}

/** Endpoint omission is permissive; an empty allow-list explicitly permits no type. */
export function isLogicalTypeAllowed(rule: EndpointTypeRule | undefined, logicalType: string): boolean {
  return rule?.allowedLogicalTypes === undefined || rule.allowedLogicalTypes.includes(logicalType);
}

/** Exact endpoint-pair omission is permissive; an empty list explicitly permits no pair. */
export function isEndpointTypePairAllowed(pairs: readonly EndpointTypePair[] | undefined, sourceLogicalType: string, targetLogicalType: string): boolean {
  return pairs === undefined || pairs.some((pair) => pair.sourceLogicalType === sourceLogicalType && pair.targetLogicalType === targetLogicalType);
}

/** A definition is module-owned unless it is explicitly owned by the protected core. */
export function isModuleRelationshipDefinition(definition: RelationshipTypeDefinition): boolean {
  return definition.ownerModuleId !== 'core';
}

/**
 * Modules cannot author protected core lineage semantics, system-managed policies, or
 * reserved lineage predicates. Definition registration must enforce this predicate.
 */
export function isPermittedRelationshipDefinitionOwnership(definition: RelationshipTypeDefinition): boolean {
  if (!isModuleRelationshipDefinition(definition)) return true;
  return definition.category !== 'lineage'
    && definition.systemManaged !== true
    && definition.predicate !== PROTECTED_LINEAGE_PREDICATE
    && definition.predicate !== PROTECTED_LINEAGE_INVERSE_PREDICATE;
}

export interface RelationshipDefinitionValidationIssue {
  readonly code: string;
  readonly message: string;
  readonly field?: string;
}

const SEMANTIC_FAMILY_PATTERN = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;

/** Pure shape/policy validation; repository ownership and duplicate checks happen during installation. */
export function validateRelationshipTypeDefinition(definition: RelationshipTypeDefinition): readonly RelationshipDefinitionValidationIssue[] {
  const issues: RelationshipDefinitionValidationIssue[] = [];
  if (!isStableIdentifier(definition.logicalId)) issues.push({ code: 'INVALID_DEFINITION_LOGICAL_ID', message: 'logicalId must be a stable identifier, not a path or display label.', field: 'logicalId' });
  if (!isModuleId(definition.ownerModuleId)) issues.push({ code: 'INVALID_DEFINITION_OWNER', message: 'ownerModuleId must be a stable lowercase module ID.', field: 'ownerModuleId' });
  if (!definition.ownerModuleVersion.trim()) issues.push({ code: 'INVALID_DEFINITION_OWNER_VERSION', message: 'ownerModuleVersion is required.', field: 'ownerModuleVersion' });
  if (definition.isDefault === true ? definition.predicate !== undefined : !isPredicateKey(definition.predicate)) issues.push({ code: 'INVALID_DEFINITION_PREDICATE', message: 'Default rules omit predicate; exact rules require a stable predicate key.', field: 'predicate' });
  if (definition.semanticFamily !== undefined && !SEMANTIC_FAMILY_PATTERN.test(definition.semanticFamily)) issues.push({ code: 'INVALID_SEMANTIC_FAMILY', message: 'semanticFamily must be a lowercase dotted or dashed identifier.', field: 'semanticFamily' });
  if (definition.carryPolicy !== undefined && !isCarryPolicy(definition.carryPolicy)) issues.push({ code: 'INVALID_CARRY_POLICY', message: 'carryPolicy must be one of always, untilInvalidated, revalidate, recompute, or never.', field: 'carryPolicy' });
  if (definition.dependencySelectors !== undefined) {
    try { normalizeDependencySelectors(definition.dependencySelectors); }
    catch (error) { issues.push({ code: 'INVALID_DEPENDENCY_SELECTORS', message: error instanceof Error ? error.message : 'dependencySelectors must contain unique valid JSON Pointers.', field: 'dependencySelectors' }); }
  }
  if (!isPermittedRelationshipDefinitionOwnership(definition)) issues.push({ code: 'PROTECTED_RELATIONSHIP_POLICY', message: 'Modules cannot author protected lineage, system-managed, or reserved predicate policy.' });
  if (definition.cardinality && !definition.cardinality.ruleId.trim()) issues.push({ code: 'INVALID_CARDINALITY_RULE', message: 'cardinality.ruleId is required.', field: 'cardinality.ruleId' });
  if (definition.required && (!definition.required.ruleId.trim() || !isRequiredRelationshipEnforcement(definition.required.enforcement))) issues.push({ code: 'INVALID_REQUIRED_RULE', message: 'required rule must have an ID and recognized enforcement.', field: 'required' });
  if (definition.allowedEndpointPairs !== undefined) {
    const seen = new Set<string>();
    if (!Array.isArray(definition.allowedEndpointPairs)) issues.push({ code: 'INVALID_ENDPOINT_PAIRS', message: 'allowedEndpointPairs must be an array.', field: 'allowedEndpointPairs' });
    else for (const pair of definition.allowedEndpointPairs) {
      if (!pair || !isStableIdentifier(pair.sourceLogicalType) || !isStableIdentifier(pair.targetLogicalType)) issues.push({ code: 'INVALID_ENDPOINT_PAIRS', message: 'Each allowed endpoint pair must contain stable sourceLogicalType and targetLogicalType identifiers.', field: 'allowedEndpointPairs' });
      else {
        const key = `${pair.sourceLogicalType}\u0000${pair.targetLogicalType}`;
        if (seen.has(key)) issues.push({ code: 'INVALID_ENDPOINT_PAIRS', message: 'allowedEndpointPairs must not contain duplicate source/target combinations.', field: 'allowedEndpointPairs' });
        seen.add(key);
      }
    }
  }
  return issues;
}
