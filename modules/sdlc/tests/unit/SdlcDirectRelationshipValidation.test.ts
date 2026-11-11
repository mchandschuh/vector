import { describe, expect, it } from 'vitest';
import { DefaultRelationshipContractValidator, type DomainValidationTransaction, type ProposedRelationship } from '../../../../src/core/relationships/index.js';
import { vdbDomainModule } from '../../index.mjs';

const namespace = 'sdlc-runtime-policy';
const validator = new DefaultRelationshipContractValidator();
const policy = (predicate: string) => {
  const entry = vdbDomainModule.relationshipDefinitions.find((candidate) => candidate.definition.predicate === predicate);
  if (!entry) throw new Error(`Missing enabled SDLC policy '${predicate}'.`);
  return entry.definition;
};
const candidate = (predicate: string, sourceLogicalType?: string, targetLogicalType?: string): ProposedRelationship => {
  const definition = policy(predicate);
  return {
    predicate,
    category: definition.category,
    source: { namespace, logicalId: 'sdlc_source', recordId: 'sdlc_source_v1', version: 1 },
    sourceLogicalType: sourceLogicalType ?? definition.source?.allowedLogicalTypes?.[0] ?? 'generic-source',
    target: { namespace, logicalId: 'sdlc_target', recordId: 'sdlc_target_v1', version: 1 },
    targetLogicalType: targetLogicalType ?? definition.target?.allowedLogicalTypes?.[0] ?? 'generic-target',
    effectiveDefinition: definition,
    definitionSource: { kind: 'namespace-exact', namespace, definitionLogicalId: definition.logicalId, definitionVersion: 1, moduleId: 'sdlc', moduleVersion: '1.0.0' },
  };
};
const validationContext = (relationships: readonly { relationshipType: string; fromRefId: string; toRefId: string }[] = []): DomainValidationTransaction => ({
  getRecord: async () => null,
  listRelationships: async (query) => relationships.filter((relationship) =>
    (!query.predicate || relationship.relationshipType === query.predicate)
    && (!query.source || relationship.fromRefId === query.source.ref.logicalId)
    && (!query.target || relationship.toRefId === query.target.ref.logicalId),
  ).slice(0, query.limit),
  listAssertions: async () => [],
  getModuleInstallation: async () => null,
});

describe('SDLC direct relationship runtime policies', () => {
  it('strictly accepts and rejects endpoint types for every catalog-enabled policy', async () => {
    const definitions = vdbDomainModule.relationshipDefinitions.map((entry) => entry.definition);
    expect(definitions.map((definition) => definition.predicate).sort()).toEqual(['addresses', 'clarifies', 'committedIn', 'constrains', 'contains', 'contradicts', 'decomposes', 'dependsOn', 'derivedFrom', 'evidencedBy', 'executedAgainst', 'executes', 'exposes', 'implements', 'invalidatedBy', 'justifiedBy', 'modifies', 'owns', 'persists', 'produces', 'publishes', 'realizes', 'references', 'requires', 'resolvedBy', 'reviewOf', 'subscribesTo', 'supersedes', 'supports', 'validates']);
    for (const definition of definitions.filter((definition) => definition.storageMode === 'direct')) {
      await expect(validator.validateCreate({ relationship: candidate(definition.predicate) }, validationContext())).resolves.toEqual([]);
      await expect(validator.validateCreate({ relationship: candidate(definition.predicate, 'not-an-sdlc-source') }, validationContext())).resolves.toEqual(expect.arrayContaining([expect.objectContaining({ code: 'RELATIONSHIP_SOURCE_TYPE_INVALID', ownerModuleId: 'sdlc' })]));
      await expect(validator.validateCreate({ relationship: candidate(definition.predicate, undefined, 'not-an-sdlc-target') }, validationContext())).resolves.toEqual(expect.arrayContaining([expect.objectContaining({ code: 'RELATIONSHIP_TARGET_TYPE_INVALID', ownerModuleId: 'sdlc' })]));
    }
  });

  it('permits recursive work decomposition but rejects a cycle without accepting the candidate', async () => {
    const recursive = candidate('decomposes', 'work-item', 'work-item');
    await expect(validator.validateCreate({ relationship: recursive }, validationContext([{ relationshipType: 'decomposes', fromRefId: 'sdlc_parent', toRefId: 'sdlc_source' }]))).resolves.toEqual([]);
    const cycle = await validator.validateCreate({ relationship: recursive }, validationContext([
      { relationshipType: 'decomposes', fromRefId: 'sdlc_target', toRefId: 'sdlc_middle' },
      { relationshipType: 'decomposes', fromRefId: 'sdlc_middle', toRefId: 'sdlc_source' },
    ]));
    expect(cycle).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'RELATIONSHIP_CYCLE_DETECTED', ownerModuleId: 'sdlc' })]));
  });

  it('accepts product decomposition of requirements while rejecting product work-item edges', async () => {
    const productRequirement = await validator.validateCreate({ relationship: candidate('decomposes', 'product', 'requirement') }, validationContext());
    expect(productRequirement).toEqual([]);
    const productWorkItem = await validator.validateCreate({ relationship: candidate('decomposes', 'product', 'work-item') }, validationContext());
    expect(productWorkItem).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'RELATIONSHIP_ENDPOINT_PAIR_INVALID', ownerModuleId: 'sdlc' })]));
  });

  it('enforces the reviewed implements and validates directions and preserves simulated state after rejection', async () => {
    await expect(validator.validateCreate({ relationship: candidate('implements', 'code-artifact', 'requirement') }, validationContext())).resolves.toEqual([]);
    await expect(validator.validateCreate({ relationship: candidate('validates', 'test-case', 'requirement') }, validationContext())).resolves.toEqual([]);
    const persisted: { relationshipType: string; fromRefId: string; toRefId: string }[] = [];
    const rejected = await validator.validateCreate({ relationship: candidate('implements', 'requirement', 'code-artifact') }, validationContext(persisted));
    expect(rejected).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'RELATIONSHIP_SOURCE_TYPE_INVALID' }), expect.objectContaining({ code: 'RELATIONSHIP_TARGET_TYPE_INVALID' })]));
    expect(persisted).toEqual([]);
  });

  it('accepts feature containment of planning issues while preserving the explicit carry matrix', async () => {
    const contains = policy('contains');
    expect(contains).toMatchObject({
      source: { allowedLogicalTypes: expect.arrayContaining(['feature']) },
      target: { allowedLogicalTypes: expect.arrayContaining(['planning-issue']) },
      cardinality: { source: 'many', target: 'many', ruleId: 'sdlc.contains.cardinality' },
      acyclic: false,
      storageMode: 'direct',
      carryPolicy: 'untilInvalidated',
    });
    await expect(validator.validateCreate({ relationship: candidate('contains', 'feature', 'planning-issue') }, validationContext())).resolves.toEqual([]);
  });

  it('rejects an invalid contains endpoint without mutating the candidate relationship state', async () => {
    const persisted: { relationshipType: string; fromRefId: string; toRefId: string }[] = [];
    const rejected = await validator.validateCreate({ relationship: candidate('contains', 'feature', 'ambiguity') }, validationContext(persisted));
    expect(rejected).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'RELATIONSHIP_TARGET_TYPE_INVALID', ownerModuleId: 'sdlc' })]));
    expect(persisted).toEqual([]);
  });
});