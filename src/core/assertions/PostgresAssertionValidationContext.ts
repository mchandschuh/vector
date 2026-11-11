import type { StorageProvider } from '../contracts/StorageProvider.js';
import type { RelationshipDefinitionResolver } from '../relationships/relationshipDefinitionResolver.js';
import { PostgresValidationRecordRepository } from '../relationships/postgresRepositories.js';
import type { AssertionInput, AssertionValidationContext } from './contracts.js';
import type { TransactionalAssertionRepository } from './contracts.js';

/** Generic read-only validation adapter; it exposes no transaction or module-domain policy to callers. */
export class PostgresAssertionValidationContext implements AssertionValidationContext {
  constructor(
    private readonly storage: StorageProvider,
    private readonly definitions: RelationshipDefinitionResolver,
    private readonly repository: TransactionalAssertionRepository,
  ) {}

  async getRecord(ref: AssertionInput['source'], tx?: import('../contracts/StorageProvider.js').StorageProviderTx) {
    return tx ? new PostgresValidationRecordRepository(tx).get(ref) : this.storage.withTransaction((ownedTx) => new PostgresValidationRecordRepository(ownedTx).get(ref));
  }

  async resolveDefinition(input: Parameters<AssertionValidationContext['resolveDefinition']>[0], _tx?: import('../contracts/StorageProvider.js').StorageProviderTx) {
    return this.definitions.resolve({
      namespace: input.namespace,
      predicate: input.predicate,
      category: input.category,
      source: { namespace: input.source.namespace, logicalId: input.source.logicalId },
      sourceLogicalType: input.source.logicalType,
      target: { namespace: input.target.namespace, logicalId: input.target.logicalId },
      targetLogicalType: input.target.logicalType,
      operation: 'create',
    });
  }

  async getModuleInstallation(namespace: string, moduleId: string, tx?: import('../contracts/StorageProvider.js').StorageProviderTx) {
    const query = tx ? tx.query.bind(tx) : this.storage.query.bind(this.storage);
    const rows = await query<{ version: string; status: 'active' | 'disabled' | 'unavailable' }>(
      'SELECT module_version AS version, status FROM installed_modules WHERE namespace = $1 AND module_id = $2',
      [namespace, moduleId],
    );
    return rows[0] ?? null;
  }

  async hasDuplicate(input: AssertionInput, tx?: import('../contracts/StorageProvider.js').StorageProviderTx): Promise<boolean> {
    return tx ? this.repository.hasDuplicateInTransaction(tx, input) : this.storage.withTransaction((ownedTx) => this.repository.hasDuplicateInTransaction(ownedTx, input));
  }
}