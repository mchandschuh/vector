import type { Clock } from '../contracts/Clock.js';
import type { IdGenerator } from '../contracts/IdGenerator.js';
import type { StorageProvider, StorageProviderTx } from '../contracts/StorageProvider.js';
import type { RelationshipTypeDefinition } from './relationshipDefinition.js';
import { validateRelationshipTypeDefinition } from './relationshipDefinition.js';
import { RegistryCollisionError } from '../contracts/RegistryCollisionError.js';
import { rejectDefinitionOwnershipTransfer, type DefinitionOwnershipPolicy } from './DefinitionOwnershipPolicy.js';
import { PostgresActiveRelationshipDefinitionRepository } from './postgresRepositories.js';
import type { RelationshipDefinitionResolver } from './relationshipDefinitionResolver.js';
import type { TemporalTransitionRequest } from '../temporal/TemporalLifecycleService.js';
import { TemporalLifecycleService } from '../temporal/TemporalLifecycleService.js';

export class RelationshipDefinitionValidationError extends Error {
  readonly code = 'DEFINITION_INVALID' as const;
  constructor(readonly issues: ReturnType<typeof validateRelationshipTypeDefinition>) {
    super(issues.map((issue) => issue.message).join(' '));
    this.name = 'RelationshipDefinitionValidationError';
  }
  get details(): { readonly issues: ReturnType<typeof validateRelationshipTypeDefinition> } { return { issues: this.issues }; }
}
export class ProtectedRelationshipDefinitionError extends Error {
  readonly code = 'DEFINITION_INVALID' as const;
  constructor(message: string, readonly details: Readonly<Record<string, unknown>> = {}) { super(message); this.name = 'ProtectedRelationshipDefinitionError'; }
}
export interface InstallRelationshipDefinitionInput { readonly namespace: string; readonly definition: RelationshipTypeDefinition; readonly installedBy: string; readonly expectedModuleId?: string; readonly allowProtectedCoreDefault?: boolean; /** Core-only marker; successor requests are unavailable until lifecycle composition exists. */ readonly temporalTransition?: TemporalTransitionRequest; }
export interface InstalledRelationshipDefinition { readonly logicalId: string; readonly recordId: string; readonly version: number; readonly namespace: string; readonly outcome: 'installed' | 'upgraded' | 'unchanged'; }
export interface RestoreRelationshipDefinitionInput { readonly namespace: string; readonly logicalId: string; readonly recordId: string; readonly restoredBy: string; readonly allowProtectedCoreDefault?: boolean; }
export interface RestoredRelationshipDefinition { readonly logicalId: string; readonly recordId: string; readonly version: number; readonly namespace: string; readonly outcome: 'restored' | 'unchanged'; }

/** Stores every policy revision as an immutable core record then atomically advances its active projection. */
export class RelationshipDefinitionService {
  constructor(private readonly storage: StorageProvider, private readonly ids: IdGenerator, private readonly clock: Clock, private readonly ownershipPolicy: DefinitionOwnershipPolicy = rejectDefinitionOwnershipTransfer, private readonly resolver?: RelationshipDefinitionResolver) {}
  async install(input: InstallRelationshipDefinitionInput): Promise<InstalledRelationshipDefinition> {
    if (input.temporalTransition) new TemporalLifecycleService().assertTransitionAllowed(input.temporalTransition);
    const result = await this.storage.withTransaction((tx) => this.installInTransaction(tx, input));
    this.resolver?.invalidate(input.namespace.trim());
    return result;
  }
  async restore(input: RestoreRelationshipDefinitionInput): Promise<RestoredRelationshipDefinition> {
    const result = await this.storage.withTransaction((tx) => this.restoreInTransaction(tx, input));
    this.resolver?.invalidate(input.namespace.trim());
    return result;
  }
  /**
   * Install within a caller-owned core compound-write transaction.
   * Commands and domain modules must use `install()` instead.
   *
   * @internal
   */
  async installInTransaction(tx: StorageProviderTx, input: InstallRelationshipDefinitionInput): Promise<InstalledRelationshipDefinition> {
    const namespace = input.namespace.trim(); const definition = input.definition;
    this.assertDefinitionAllowed(namespace, definition, input.expectedModuleId, input.allowProtectedCoreDefault);
    await this.lockAndAssertSelectorOwner(new PostgresActiveRelationshipDefinitionRepository(tx), namespace, definition);
    const existing = await tx.query<ExistingRow>('SELECT lr.current_record_id, lr.latest_version, rv.payload FROM logical_records lr JOIN record_versions rv ON rv.record_id = lr.current_record_id AND rv.namespace = lr.namespace WHERE lr.namespace = $1 AND lr.logical_id = $2', [namespace, definition.logicalId]);
    const serialized = JSON.stringify(definition);
    if (existing[0] && stableJson(existing[0].payload) === stableJson(definition)) return { logicalId: definition.logicalId, recordId: existing[0].current_record_id, version: existing[0].latest_version, namespace, outcome: 'unchanged' };
    const recordId = this.ids.generateRecordId(); const now = this.clock.now(); const version = (existing[0]?.latest_version ?? 0) + 1;
    if (existing[0]) {
      await tx.execute('UPDATE record_versions SET is_current = false, status = $1 WHERE record_id = $2 AND namespace = $3', ['superseded', existing[0].current_record_id, namespace]);
      await tx.execute('UPDATE logical_records SET current_record_id = $1, latest_version = $2, updated_at = $3 WHERE namespace = $4 AND logical_id = $5', [recordId, version, now, namespace, definition.logicalId]);
    } else {
      await tx.execute("INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at) VALUES ($1, $2, 'relationship-type-definition', 'system', $3, 1, $4, $5, $4)", [definition.logicalId, namespace, recordId, now, input.installedBy]);
    }
    await tx.execute("INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, title, content, payload, metadata, evidence_mode, created_at, created_by, previous_version_id) VALUES ($1, $2, $3, 'relationship-type-definition', 'system', $4, true, 'active', $5, $6, $7, $8, 'none-explicit', $9, $10, $11)", [recordId, definition.logicalId, namespace, version, `${definition.predicate ?? 'default'} relationship definition`, 'Immutable relationship policy definition.', serialized, JSON.stringify({ ownerModuleId: definition.ownerModuleId, ownerModuleVersion: definition.ownerModuleVersion }), now, input.installedBy, existing[0]?.current_record_id ?? null]);
    await new PostgresActiveRelationshipDefinitionRepository(tx).replace({ namespace, definition, recordId, version, watermark: now });
    return { logicalId: definition.logicalId, recordId, version, namespace, outcome: existing[0] ? 'upgraded' : 'installed' };
  }

  /** Restores one explicitly selected immutable policy revision and its projection atomically. */
  async restoreInTransaction(tx: StorageProviderTx, input: RestoreRelationshipDefinitionInput): Promise<RestoredRelationshipDefinition> {
    const namespace = input.namespace.trim(); const logicalId = input.logicalId.trim(); const recordId = input.recordId.trim();
    if (!namespace || !logicalId || !recordId) throw new ProtectedRelationshipDefinitionError('Namespace, logical ID, and immutable record ID are required to restore a relationship definition.');
    const rows = await tx.query<RestoreRow>(`SELECT lr.current_record_id, lr.latest_version, rv.record_id, rv.version, rv.payload
      FROM logical_records lr JOIN record_versions rv ON rv.namespace = lr.namespace AND rv.logical_id = lr.logical_id
      WHERE lr.namespace = $1 AND lr.logical_id = $2 AND lr.logical_type = 'relationship-type-definition' AND rv.record_id = $3 FOR UPDATE`, [namespace, logicalId, recordId]);
    const target = rows[0];
    if (!target) throw new ProtectedRelationshipDefinitionError('The requested immutable relationship definition revision does not exist.', { namespace, logicalId, recordId });
    const definition = target.payload as RelationshipTypeDefinition;
    if (definition.logicalId !== logicalId) throw new ProtectedRelationshipDefinitionError('The selected immutable revision does not match its logical definition ID.', { namespace, logicalId, recordId });
    this.assertDefinitionAllowed(namespace, definition, undefined, input.allowProtectedCoreDefault);
    const projection = new PostgresActiveRelationshipDefinitionRepository(tx);
    await this.lockAndAssertSelectorOwner(projection, namespace, definition);
    if (target.current_record_id === recordId) return { logicalId, recordId, version: target.version, namespace, outcome: 'unchanged' };
    const now = this.clock.now();
    await tx.execute("UPDATE record_versions SET is_current = false, status = 'superseded' WHERE namespace = $1 AND logical_id = $2", [namespace, logicalId]);
    await tx.execute("UPDATE record_versions SET is_current = true, status = 'active' WHERE namespace = $1 AND logical_id = $2 AND record_id = $3", [namespace, logicalId, recordId]);
    await tx.execute('UPDATE logical_records SET current_record_id = $1, updated_at = $2 WHERE namespace = $3 AND logical_id = $4', [recordId, now, namespace, logicalId]);
    await projection.replace({ namespace, definition, recordId, version: target.version, watermark: now });
    return { logicalId, recordId, version: target.version, namespace, outcome: 'restored' };
  }

  private assertDefinitionAllowed(namespace: string, definition: RelationshipTypeDefinition, expectedModuleId?: string, allowProtectedCoreDefault?: boolean): void {
    const issues = validateRelationshipTypeDefinition(definition); if (issues.length) throw new RelationshipDefinitionValidationError(issues);
    if (expectedModuleId && definition.ownerModuleId !== expectedModuleId) throw new ProtectedRelationshipDefinitionError('Definition owner does not match the installing module.', { expectedModuleId, ownerModuleId: definition.ownerModuleId, logicalId: definition.logicalId });
    const protectedCore = definition.ownerModuleId === 'core' && definition.isDefault === true && namespace === 'default' && (definition.category === 'logical' || definition.category === 'evidentiary');
    if (definition.ownerModuleId === 'core' && !protectedCore) throw new ProtectedRelationshipDefinitionError('Only the protected core default may be core-owned.', { ownerModuleId: definition.ownerModuleId, logicalId: definition.logicalId, namespace });
    if (protectedCore !== Boolean(allowProtectedCoreDefault)) throw new ProtectedRelationshipDefinitionError('Only verified core bootstrap may install or restore the protected core default.', { logicalId: definition.logicalId, namespace });
  }
  private async lockAndAssertSelectorOwner(projection: PostgresActiveRelationshipDefinitionRepository, namespace: string, definition: RelationshipTypeDefinition): Promise<void> {
    const selector = definition.isDefault ? `default:${definition.category}` : `predicate:${definition.predicate}`;
    const incumbent = await projection.lockSelectorOwner(namespace, definition);
    if (incumbent && (incumbent.logicalId !== definition.logicalId || incumbent.moduleId !== definition.ownerModuleId) && !this.ownershipPolicy.mayReplace({ namespace, selector, existing: incumbent, candidate: definition })) throw new RegistryCollisionError({ kind: 'predicate-definition', key: selector, namespace, existing: { source: 'definition', moduleId: incumbent.moduleId, definitionLogicalId: incumbent.logicalId }, candidate: { source: 'definition', moduleId: definition.ownerModuleId, definitionLogicalId: definition.logicalId }, policy: 'rejected', repairHint: 'Revise the existing definition under its stable logical ID and owner, or use a future explicitly authorized ownership-transfer policy.' });
  }
}
interface ExistingRow { current_record_id: string; latest_version: number; payload: unknown; }
interface RestoreRow { current_record_id: string; latest_version: number; record_id: string; version: number; payload: unknown; }
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') { const object = value as Record<string, unknown>; return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${stableJson(object[key])}`).join(',')}}`; }
  return JSON.stringify(value);
}

export const PROTECTED_CORE_DEFAULT_RELATIONSHIP_DEFINITION: RelationshipTypeDefinition = { logicalId: 'relationship_definition_core_default', isDefault: true, category: 'logical', semanticFamily: 'core.generic', storageMode: 'direct', ownerModuleId: 'core', ownerModuleVersion: '1.0.0' };
export const PROTECTED_CORE_EVIDENTIARY_DEFAULT_RELATIONSHIP_DEFINITION: RelationshipTypeDefinition = { logicalId: 'relationship_definition_core_evidentiary_default', isDefault: true, category: 'evidentiary', semanticFamily: 'core.generic', storageMode: 'direct', ownerModuleId: 'core', ownerModuleVersion: '1.0.0' };
