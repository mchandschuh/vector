import { describe, expect, it } from 'vitest';
import {
  DefaultErrorMapper,
  DomainValidationError,
  ModuleConflictError,
  ModuleInstallationInUseError,
  ModuleUpgradeCompatibilityError,
  ModuleIntegrityError,
  ModuleSourceRejectedError,
  ModuleUnavailableError,
  RelationshipContractError,
} from '../../../src/core/contracts/index.js';

describe('typed module and domain errors', () => {
  it('preserves actionable unavailable-module context without parsing a message', () => {
    const error = new ModuleUnavailableError({ moduleId: 'sample', namespace: 'work', operation: 'install', repairHint: 'verify source' });
    expect(error).toMatchObject({ name: 'ModuleUnavailableError', kind: 'MODULE_UNAVAILABLE', details: { moduleId: 'sample', namespace: 'work', operation: 'install' } });
  });

  it('reports a module identity conflict with the complete competing identities', () => {
    const existing = { moduleId: 'sample', moduleVersion: '1.0.0', sourceKind: 'package' as const, canonicalSourceLocation: '@vector/sample', entrypoint: 'index.js', apiVersion: 1 as const };
    const error = new ModuleConflictError({ moduleId: 'sample', existing, candidate: { ...existing, moduleVersion: '2.0.0' }, conflictingFields: ['moduleVersion'] });
    expect(error.details).toMatchObject({ moduleId: 'sample', conflictingFields: ['moduleVersion'], existing, candidate: { moduleVersion: '2.0.0' } });
  });

  it('keeps contract and domain validation evidence in mapper-compatible details', () => {
    const violations = [{ severity: 'error' as const, code: 'INVALID', message: 'Invalid.' }];
    expect(new RelationshipContractError({ violations, predicate: 'dependsOn' })).toMatchObject({ code: 'RELATIONSHIP_CONTRACT_INVALID', details: { violations, predicate: 'dependsOn' } });
    expect(new DomainValidationError({ violations, executedValidatorIds: ['sample/policy'], operation: 'relationship-create' })).toMatchObject({ code: 'DOMAIN_VALIDATION_FAILED', details: { violations, executedValidatorIds: ['sample/policy'] } });
  });

  it('maps typed module and contract errors by class rather than message text', () => {
    const mapper = new DefaultErrorMapper();
    const unavailable = new ModuleUnavailableError({ moduleId: 'sample', operation: 'load' });
    Object.defineProperty(unavailable, 'message', { value: 'unrelated text' });
    expect(mapper.map(unavailable)).toMatchObject({ code: 'MODULE_UNAVAILABLE', details: { moduleId: 'sample' } });
    expect(mapper.map(new RelationshipContractError({ violations: [{ severity: 'error', code: 'X', message: 'not found but not a lookup' }] }))).toMatchObject({ code: 'RELATIONSHIP_CONTRACT_INVALID' });
    expect(mapper.map(new ModuleSourceRejectedError({ moduleId: 'sample', sourceKind: 'local-path', sourceLocation: '/elsewhere', reason: 'outside trust root' }))).toMatchObject({ code: 'MODULE_SOURCE_REJECTED' });
    expect(mapper.map(new ModuleIntegrityError({ moduleId: 'sample', expected: 'sha256:expected', actual: 'sha256:actual' }))).toMatchObject({ code: 'MODULE_INTEGRITY_INVALID' });
    const identity = { moduleId: 'sample', moduleVersion: '1', sourceKind: 'package' as const, canonicalSourceLocation: '@v/sample', entrypoint: 'index.js', apiVersion: 1 as const };
    expect(mapper.map(new ModuleConflictError({ moduleId: 'sample', existing: identity, candidate: { ...identity, moduleVersion: '2' }, conflictingFields: ['moduleVersion'] }))).toMatchObject({ code: 'MODULE_CONFLICT' });
    expect(mapper.map(new ModuleInstallationInUseError({ moduleId: 'sample', namespace: 'work', dependencies: { activeDefinitionProjections: 1, activeGovernedRelationships: 0, currentModuleSchemas: 0 }, repairHint: 'retain it' }))).toMatchObject({ code: 'MODULE_INSTALLATION_IN_USE', details: { namespace: 'work' } });
    expect(mapper.map(new ModuleUpgradeCompatibilityError({ moduleId: 'sample', namespace: 'work', definitionLogicalId: 'definition_covers', governedRelationshipCount: 2, repairHint: 'supply a plan' }))).toMatchObject({ code: 'MODULE_UPGRADE_COMPATIBILITY_REQUIRED', details: { governedRelationshipCount: 2 } });
  });

  it('freezes the top-level details DTO so callers cannot alter reported evidence', () => {
    const error = new ModuleUnavailableError({ moduleId: 'sample', operation: 'load' });
    expect(Object.isFrozen(error.details)).toBe(true);
  });
});