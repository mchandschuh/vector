/**
 * Unit tests for the context factory.
 */

import { describe, it, expect } from 'vitest';
import { createContext } from '../../../src/core/cli/ContextFactory.js';
import { JsonOutputFormatter, HumanOutputFormatter } from '../../../src/core/contracts/OutputFormatter.js';
import type { VdbResolvedConfig } from '../../../src/core/config/configTypes.js';
import type { StorageProvider } from '../../../src/core/contracts/StorageProvider.js';
import type { EmbeddingProvider } from '../../../src/core/contracts/EmbeddingProvider.js';
import type { ModuleInstallationService, ModuleRegistry } from '../../../src/core/modules/index.js';
import type { RelationshipDefinitionResolver } from '../../../src/core/relationships/relationshipDefinitionResolver.js';
import type { DomainValidationRunner, RelationshipContractValidator } from '../../../src/core/relationships/validators.js';
import type { RelationshipMutationCoordinator } from '../../../src/core/relationships/RelationshipMutationCoordinator.js';

function makeConfig(): VdbResolvedConfig {
  return {
    database: {
      host: 'localhost',
      port: 5432,
      database: 'vdb_test',
      user: 'postgres',
      password: '',
      ssl: false,
    },
    embedding: {
      provider: 'openrouter',
      model: 'openai/text-embedding-3-small',
      dimensions: 1536,
    },
    logging: { level: 'info', format: 'text' },
    resolvedAt: new Date(),
    cwd: '/tmp/project',
  };
}

function makeFakeStorage(): StorageProvider & { closed: boolean } {
  const fake = {
    closed: false,
    async migrate() {},
    async healthCheck() {
      return {
        ok: true,
        database: 'vdb_test',
        extensions: { vector: true, age: true },
        tables: {
          namespaces: true,
          logical_records: true,
          record_versions: true,
          relationships: true,
        },
        moduleInfrastructure: { installedModulesTable: true, activeRelationshipDefinitionsTable: true, indexes: { installedModulesLogicalId: true, installedModulesStatusModule: true, installedModulesRuntimeIdentityActive: true, activeDefinitionsPredicate: true, activeDefinitionsDefault: true, activeDefinitionsLookup: true } },
      };
    },
    async withTransaction<T>(fn: (tx: never) => Promise<T>): Promise<T> {
      return fn(undefined as never);
    },
    async query() {
      return [];
    },
    async execute() {
      return 0;
    },
    async close() {
      fake.closed = true;
    },
  };
  return fake;
}

const fakeEmbeddings: EmbeddingProvider = {
  providerName: 'fake',
  async modelInfo() {
    return { provider: 'fake', model: 'fake', supportsBatch: false };
  },
  async embed() {
    return {
      vector: [0],
      provider: 'fake',
      model: 'fake',
      dimensions: 1,
      embeddedAt: new Date().toISOString(),
    };
  },
};

describe('createContext', () => {
  it('wires all context services from config', () => {
    const config = makeConfig();
    const storage = makeFakeStorage();

    const { context } = createContext({ config, storage, embeddings: fakeEmbeddings });

    expect(context.config).toBe(config);
    expect(context.storage).toBe(storage);
    expect(context.embeddings).toBe(fakeEmbeddings);
    expect(context.cwd).toBe('/tmp/project');
    expect(context.clock.now()).toBeTypeOf('string');
    expect(context.ids.generateRecordId()).toMatch(/^rec_/);
    expect(context.search).toBeDefined();
    expect(context.registry).toBeDefined();
    expect(context.namespaces).toBeDefined();
    expect(context.assertions).toBeDefined();
    expect(context.mutationPlans).toBeDefined();
    expect(context.workflowTargets).toBeDefined(); expect(context.workflowReadiness).toBeDefined();
    expect('repository' in context).toBe(false);
    expect('transaction' in context).toBe(false);
  });

  it('selects the human formatter by default and JSON formatter in json mode', () => {
    const config = makeConfig();

    const human = createContext({
      config,
      storage: makeFakeStorage(),
      embeddings: fakeEmbeddings,
    }).context;
    expect(human.formatter).toBeInstanceOf(HumanOutputFormatter);
    expect(human.jsonMode).toBe(false);

    const json = createContext({
      config,
      storage: makeFakeStorage(),
      embeddings: fakeEmbeddings,
      jsonMode: true,
    }).context;
    expect(json.formatter).toBeInstanceOf(JsonOutputFormatter);
    expect(json.jsonMode).toBe(true);
  });

  it('propagates dryRun and closes storage on close()', async () => {
    const config = makeConfig();
    const storage = makeFakeStorage();

    const built = createContext({
      config,
      storage,
      embeddings: fakeEmbeddings,
      dryRun: true,
    });

    expect(built.context.dryRun).toBe(true);
    expect(storage.closed).toBe(false);

    await built.close();
    expect(storage.closed).toBe(true);
  });

  it('injects module and governance services without changing the supplied instances', () => {
    const moduleRegistry = { get: () => undefined, getAll: () => [], register: () => undefined } as ModuleRegistry;
    const moduleInstallations = { list: async () => [], install: async () => { throw new Error('unused'); }, validate: async () => ({ moduleId: 'x', namespace: 'default', valid: true, checks: [] }), diagnose: async () => [] } as ModuleInstallationService;
    const relationshipDefinitionResolver = { resolve: async () => { throw new Error('unused'); }, invalidate() {} } as RelationshipDefinitionResolver;
    const relationshipContractValidator = { validateCreate: async () => [] } as RelationshipContractValidator;
    const domainValidationRunner = { selectValidators: () => [], validateMutation: async () => ({ violations: [], executedValidatorIds: [], hasBlockingViolations: false }) } as DomainValidationRunner;
    const relationshipMutations = { create: async () => { throw new Error('unused'); } } as RelationshipMutationCoordinator;

    const { context } = createContext({ config: makeConfig(), storage: makeFakeStorage(), embeddings: fakeEmbeddings, moduleRegistry, moduleInstallations, relationshipDefinitionResolver, relationshipContractValidator, domainValidationRunner, relationshipMutations });

    expect(context.moduleRegistry).toBe(moduleRegistry);
    expect(context.moduleInstallations).toBe(moduleInstallations);
    expect(context.relationshipDefinitionResolver).toBe(relationshipDefinitionResolver);
    expect(context.relationshipContractValidator).toBe(relationshipContractValidator);
    expect(context.domainValidationRunner).toBe(domainValidationRunner);
    expect(context.relationshipMutations).toBe(relationshipMutations);
  });
});
