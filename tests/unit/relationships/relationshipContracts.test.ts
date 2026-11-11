import { describe, expect, it } from 'vitest';
import {
  authorizeRelationshipMutation, hasBlockingDomainViolations, isLogicalTypeAllowed,
  isPermittedRelationshipDefinitionOwnership, sortDomainValidators,
  validateRelationshipTypeDefinition,
  type DomainValidationRunner, type DomainValidationTransaction,
  type DomainValidator, type ProposedMutation, type RelationshipContractValidator,
  type RelationshipDefinitionResolver, type RelationshipQuery, type RelationshipTypeDefinition,
} from '../../../src/core/contracts/index.js';

describe('relationship policy contracts', () => {
  const logical = { namespace: 'project-a', logicalId: 'decision-1' };
  const v1 = { ...logical, recordId: 'record-v1', version: 1 };
  const v2 = { ...logical, recordId: 'record-v2', version: 2 };
  const definition: RelationshipTypeDefinition = { logicalId: 'definition-implements', predicate: 'implements', category: 'logical', semanticFamily: 'delivery.implementation', cardinality: { ruleId: 'implementation-cardinality', source: 'many', target: 'one' }, required: { ruleId: 'implementation-required', direction: 'source', counterpart: { allowedLogicalTypes: ['artifact'] }, enforcement: 'warning' }, ownerModuleId: 'example.module', ownerModuleVersion: '1.0.0' };
  const relationship = { predicate: 'implements', category: 'logical' as const, source: v2, sourceLogicalType: 'work-item', target: { namespace: 'project-a', logicalId: 'artifact-1', recordId: 'artifact-v1', version: 1 }, targetLogicalType: 'artifact', effectiveDefinition: definition, definitionSource: { kind: 'namespace-exact' as const, namespace: 'project-a', definitionLogicalId: definition.logicalId, definitionVersion: 3, moduleId: 'example.module', moduleVersion: '1.0.0' } };

  it('keeps omitted endpoint rules permissive and empty rules explicitly denying', () => {
    expect(isLogicalTypeAllowed(undefined, 'decision')).toBe(true);
    expect(isLogicalTypeAllowed({ allowedLogicalTypes: [] }, 'decision')).toBe(false);
  });
  it('validates definition shape, semantic family, default selection, and protected ownership', () => {
    expect(validateRelationshipTypeDefinition(definition)).toEqual([]);
    expect(validateRelationshipTypeDefinition({ ...definition, isDefault: true, predicate: 'invalid', semanticFamily: 'Bad Family' }).map(({ code }) => code)).toEqual(expect.arrayContaining(['INVALID_DEFINITION_PREDICATE', 'INVALID_SEMANTIC_FAMILY']));
    expect(isPermittedRelationshipDefinitionOwnership({ ...definition, systemManaged: true })).toBe(false);
    expect(isPermittedRelationshipDefinitionOwnership({ ...definition, predicate: 'revisionOf' })).toBe(false);
    expect(validateRelationshipTypeDefinition({ ...definition, logicalId: 'schemas/definition.json', ownerModuleId: 'Example Module', predicate: 'implements policy' }).map(({ code }) => code)).toEqual(expect.arrayContaining(['INVALID_DEFINITION_LOGICAL_ID', 'INVALID_DEFINITION_OWNER', 'INVALID_DEFINITION_PREDICATE']));
  });
  it('records structured definition-resolution trace entries', async () => {
    const resolver: RelationshipDefinitionResolver = { async resolve() { return { definition, source: relationship.definitionSource, resolutionTrace: [{ kind: 'namespace-exact', outcome: 'not-found' }, { kind: 'namespace-default', outcome: 'selected', definitionLogicalId: definition.logicalId, detail: 'fallback selected' }] }; }, invalidate() {} };
    await expect(resolver.resolve({ namespace: 'project-a', predicate: 'implements', category: 'logical', source: logical, sourceLogicalType: 'work-item', target: { namespace: 'project-a', logicalId: 'artifact-1' }, targetLogicalType: 'artifact', operation: 'create' })).resolves.toMatchObject({ resolutionTrace: [{ outcome: 'not-found' }, { outcome: 'selected', definitionLogicalId: definition.logicalId }] });
  });
  it('makes query scope and exact-versus-logical matching explicit', () => {
    const query: RelationshipQuery = { scope: { kind: 'namespace', namespace: 'project-a' }, source: { ref: v2, match: 'version' }, target: { ref: logical, match: 'logical' }, predicate: 'implements' };
    expect(query.scope).toEqual({ kind: 'namespace', namespace: 'project-a' });
  });
  it('models every normalized mutation variant with identity where deletion needs it', () => {
    const create: ProposedMutation = { operation: 'relationship-create', actorId: 'cli', namespace: 'project-a', dryRun: true, relationship };
    const remove: ProposedMutation = { operation: 'relationship-delete', actorId: 'cli', namespace: 'project-a', dryRun: false, relationshipId: 'relationship-7' };
    const update: ProposedMutation = { operation: 'record-update', actorId: 'cli', namespace: 'project-a', dryRun: false, record: { logical, current: v1, candidate: v2, logicalType: 'decision', status: 'active', changedFields: ['content'] } };
    expect([create.operation, remove.relationshipId, update.record.changedFields[0]]).toEqual(['relationship-create', 'relationship-7', 'content']);
  });
  it('offers a typed read-only transaction model including future assertions', async () => {
    const tx: DomainValidationTransaction = { async getRecord() { return null; }, async listRelationships() { return []; }, async listAssertions() { return []; }, async getModuleInstallation() { return null; } };
    await expect(tx.listAssertions({ relationship: { scope: { kind: 'namespaces', namespaces: ['project-a', 'project-b'] } } })).resolves.toEqual([]);
  });
  it('keeps validated relationship input canonical', async () => {
    const validator: RelationshipContractValidator = { async validateCreate(input) { expect(input.relationship).toBe(relationship); return []; } };
    const tx: DomainValidationTransaction = { async getRecord() { return null; }, async listRelationships() { return []; }, async listAssertions() { return []; }, async getModuleInstallation() { return null; } };
    await expect(validator.validateCreate({ relationship }, tx)).resolves.toEqual([]);
  });
  it('selects and returns deterministic validator execution outcomes', async () => {
    const validators: DomainValidator[] = [{ id: 'z', moduleId: 'beta', async validateMutation() { return []; } }, { id: 'a', moduleId: 'alpha', async validateMutation() { return []; } }];
    expect(sortDomainValidators(validators).map((item) => item.id)).toEqual(['a', 'z']);
    const runner: DomainValidationRunner = { selectValidators() { return sortDomainValidators(validators); }, async validateMutation() { return { violations: [{ severity: 'warning', code: 'W', message: 'warning' }], executedValidatorIds: ['alpha/a', 'beta/z'], hasBlockingViolations: false }; } };
    const mutation: ProposedMutation = { operation: 'relationship-create', actorId: 'cli', namespace: 'project-a', dryRun: false, relationship };
    await expect(runner.validateMutation({ async getRecord() { return null; }, async listRelationships() { return []; }, async listAssertions() { return []; }, async getModuleInstallation() { return null; } }, mutation)).resolves.toMatchObject({ executedValidatorIds: ['alpha/a', 'beta/z'], hasBlockingViolations: false });
    expect(hasBlockingDomainViolations([{ severity: 'error', code: 'E', message: 'error' }])).toBe(true);
  });
  it('permits only system-authored immediate revisionOf lineage and no inverse/custom lineage writes', () => {
    expect(authorizeRelationshipMutation({ actor: 'system', predicate: 'revisionOf', category: 'lineage', systemManaged: true, source: v2, target: v1 }).allowed).toBe(true);
    expect(authorizeRelationshipMutation({ actor: 'system', predicate: 'customLineage', category: 'lineage', systemManaged: true, source: v2, target: v1 }).allowed).toBe(false);
    expect(authorizeRelationshipMutation({ actor: 'system', predicate: 'hasRevision', category: 'logical', systemManaged: true, source: v1, target: v2 }).allowed).toBe(false);
  });
});
