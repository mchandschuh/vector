/** Stable identifiers are protocol values, not labels or filesystem locations. */
export type StableIdentifier = string;
export type ModuleId = StableIdentifier;
export type DefinitionLogicalId = StableIdentifier;
export type SchemaLogicalId = DefinitionLogicalId;
export type PredicateKey = StableIdentifier;
export type AuditRuleId = StableIdentifier;

const STABLE_IDENTIFIER_PATTERN = /^[a-z][a-zA-Z0-9]*(?:[._-][a-zA-Z0-9]+)*$/;
const MODULE_ID_PATTERN = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;
const AUDIT_RULE_ID_PATTERN = /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9-]*)+$/;

/** Accepts immutable logical, predicate, and rule components; whitespace and paths are never IDs. */
export function isStableIdentifier(value: unknown): value is StableIdentifier {
  return typeof value === 'string' && STABLE_IDENTIFIER_PATTERN.test(value);
}

/** Module IDs are lowercase dotted or kebab-case names chosen by the module author exactly once. */
export function isModuleId(value: unknown): value is ModuleId {
  return typeof value === 'string' && MODULE_ID_PATTERN.test(value);
}

/** Predicate keys are protocol keys, not display labels; camelCase and kebab-case remain supported. */
export function isPredicateKey(value: unknown): value is PredicateKey {
  return isStableIdentifier(value);
}

/** Audit rule IDs are owner-qualified dotted keys, for example `core.module.availability`. */
export function isAuditRuleId(value: unknown): value is AuditRuleId {
  return typeof value === 'string' && AUDIT_RULE_ID_PATTERN.test(value);
}

/** Immutable identity of a namespace-scoped installed-module projection row. */
export interface InstalledModuleProjectionId {
  readonly namespace: string;
  readonly moduleId: ModuleId;
}

/** Immutable identity of one namespace-scoped active-definition projection row. */
export interface ActiveDefinitionProjectionId {
  readonly namespace: string;
  readonly definitionLogicalId: DefinitionLogicalId;
}

/** Deterministic cache/map key, never a replacement for its database constraint. */
export function installedModuleProjectionKey(id: InstalledModuleProjectionId): string {
  return JSON.stringify([id.namespace, id.moduleId]);
}

/** Deterministic cache/map key, never derived from an artifact path. */
export function activeDefinitionProjectionKey(id: ActiveDefinitionProjectionId): string {
  return JSON.stringify([id.namespace, id.definitionLogicalId]);
}