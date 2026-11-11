/**
 * Health check report for storage provider.
 */
export interface HealthReport {
  ok: boolean;
  database: string;
  extensions: {
    vector: boolean;
    age: boolean;
  };
  tables: {
    namespaces: boolean;
    logical_records: boolean;
    record_versions: boolean;
    relationships: boolean;
  };
  moduleInfrastructure: {
    installedModulesTable: boolean;
    activeRelationshipDefinitionsTable: boolean;
    indexes: {
      installedModulesLogicalId: boolean;
      installedModulesStatusModule: boolean;
      installedModulesRuntimeIdentityActive: boolean;
      activeDefinitionsPredicate: boolean;
      activeDefinitionsDefault: boolean;
      activeDefinitionsLookup: boolean;
    };
  };
  assertionInfrastructure: {
    relationshipAssertionsTable: boolean;
    assertionEvidenceRefsTable: boolean;
    indexes: {
      assertionsSourceExact: boolean;
      assertionsTargetExact: boolean;
      assertionsDefinitionRecord: boolean;
      assertionsIngestionSequence: boolean;
      evidenceReverseExact: boolean;
    };
  };
  temporalInfrastructure: {
    tables: {
      recordTemporalRevisions: boolean;
      segments: boolean;
      revisions: boolean;
      events: boolean;
      projectionWork: boolean;
      projectionWatermarks: boolean;
      projectionRows: boolean;
      backfillRepairs: boolean;
    };
  };
  temporalOperational?: {
    projection: {
      maxCanonicalSourceSequence: number;
      pendingWork: number;
      failedWork: number;
      laggingWatermarks: number;
      failedWatermarks: number;
    };
    repairs: {
      openBackfillRepairs: number;
    };
  };
  error?: string;
}

/**
 * Transaction-scoped storage capability supplied only to a core `withTransaction`
 * callback. This is an internal composition mechanism, never a command or domain
 * module extension API.
 *
 * @internal
 */
export interface StorageProviderTx {
  /**
   * Execute a query and return results.
   */
  query<T = unknown>(sql: string, params?: unknown[]): Promise<T[]>;

  /**
   * Execute a statement (INSERT, UPDATE, DELETE).
   */
  execute(sql: string, params?: unknown[]): Promise<number>;
}

/**
 * Storage provider abstraction for database operations.
 * Allows swapping between different storage backends.
 */
export interface StorageProvider {
  /**
   * Run database migrations.
   */
  migrate(): Promise<void>;

  /**
   * Perform a health check on the storage backend.
   */
  healthCheck(): Promise<HealthReport>;

  /**
   * Execute a core orchestration callback within one transaction. Public service
   * façades may use this to own their unit of work; compound writes pass the supplied
   * transaction only to `@internal` transaction-aware helpers.
   * @param fn Function to execute within the transaction
   * @returns Result of the function
   */
  withTransaction<T>(fn: (tx: StorageProviderTx) => Promise<T>): Promise<T>;

  /**
   * Execute a query and return results.
   */
  query<T = unknown>(sql: string, params?: unknown[]): Promise<T[]>;

  /**
   * Execute a statement (INSERT, UPDATE, DELETE).
   */
  execute(sql: string, params?: unknown[]): Promise<number>;

  /**
   * Close the storage provider and release resources.
   */
  close(): Promise<void>;
}