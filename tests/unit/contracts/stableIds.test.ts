import { describe, expect, it } from 'vitest';
import { activeDefinitionProjectionKey, installedModuleProjectionKey, isAuditRuleId, isModuleId, isPredicateKey, isStableIdentifier } from '../../../src/core/contracts/index.js';

describe('stable DTO identifiers', () => {
  it('accepts protocol IDs while rejecting filesystem paths, whitespace, and display labels', () => {
    expect(isStableIdentifier('relationship_definition_core_default')).toBe(true);
    expect(isPredicateKey('dependsOn')).toBe(true);
    expect(isStableIdentifier('Core default policy')).toBe(false);
    expect(isStableIdentifier('schemas/definitions/policy.json')).toBe(false);
  });

  it('keeps module IDs immutable lowercase protocol keys', () => {
    expect(isModuleId('sample')).toBe(true);
    expect(isModuleId('audit-alpha')).toBe(true);
    expect(isModuleId('example.module')).toBe(true);
    expect(isModuleId('SAMPLE')).toBe(false);
    expect(isModuleId('module/path')).toBe(false);
  });

  it('requires owner-qualified audit rule IDs', () => {
    expect(isAuditRuleId('core.module.availability')).toBe(true);
    expect(isAuditRuleId('availability')).toBe(false);
    expect(isAuditRuleId('Core.module.availability')).toBe(false);
  });

  it('forms projection keys solely from namespace-qualified durable tuples', () => {
    expect(installedModuleProjectionKey({ namespace: 'default', moduleId: 'sample' })).toBe('["default","sample"]');
    expect(activeDefinitionProjectionKey({ namespace: 'default', definitionLogicalId: 'relationship_definition_core_default' })).toBe('["default","relationship_definition_core_default"]');
  });
});