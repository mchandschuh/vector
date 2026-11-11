import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateRelationshipTypeDefinition } from '../../../src/core/relationships/relationshipDefinition.js';
import { SchemaValidator } from '../../../src/core/schemas/SchemaValidator.js';

const definition = (overrides: Record<string, unknown> = {}) => ({
  logicalId: 'policy-definition', predicate: 'dependsOn', category: 'logical' as const,
  carryPolicy: 'revalidate' as const, ownerModuleId: 'audit', ownerModuleVersion: '1.0.0', ...overrides,
});

describe('relationship definition temporal policy validation', () => {
  it('accepts every recognized carry policy and valid RFC 6901 dependency selectors', () => {
    for (const carryPolicy of ['always', 'untilInvalidated', 'revalidate', 'recompute', 'never']) {
      expect(validateRelationshipTypeDefinition(definition({ carryPolicy, dependencySelectors: { source: ['', '/a~1b'], target: ['/status'] } }))).toEqual([]);
    }
  });

  it('rejects unrecognized carry policies and malformed or duplicate dependency selectors before installation', () => {
    expect(validateRelationshipTypeDefinition(definition({ carryPolicy: 'invented' } as never))).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'INVALID_CARRY_POLICY', field: 'carryPolicy' })]));
    expect(validateRelationshipTypeDefinition(definition({ dependencySelectors: { source: ['/a', '/a'] } }))).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'INVALID_DEPENDENCY_SELECTORS', field: 'dependencySelectors' })]));
    expect(validateRelationshipTypeDefinition(definition({ dependencySelectors: { target: ['not-a-pointer'] } }))).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'INVALID_DEPENDENCY_SELECTORS', field: 'dependencySelectors' })]));
    expect(validateRelationshipTypeDefinition(definition({ dependencySelectors: { source: ['/ok'], unknown: ['/no'] } }))).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'INVALID_DEPENDENCY_SELECTORS', field: 'dependencySelectors' })]));
    expect(validateRelationshipTypeDefinition(definition({ dependencySelectors: { source: 'not-an-array' } } as never))).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'INVALID_DEPENDENCY_SELECTORS', field: 'dependencySelectors' })]));
  });

  it('accepts valid selectors and rejects malformed, duplicate, or unknown selector fields in the canonical JSON schema', () => {
    const artifact = JSON.parse(readFileSync(join(process.cwd(), 'modules/core/schemas/definitions/records/core-record-relationship-type-definition.definition.json'), 'utf8')) as { payload: { jsonSchema: { examples: Array<Record<string, unknown>> } } };
    const example = artifact.payload.jsonSchema.examples[0]!;
    const envelope = (dependencySelectors: unknown) => ({ ...example, payload: { ...(example.payload as Record<string, unknown>), dependencySelectors } });
    const validator = new SchemaValidator();

    expect(validator.validate(artifact.payload.jsonSchema as Record<string, unknown>, envelope({ source: ['/status'], target: [''] })).valid).toBe(true);
    expect(validator.validate(artifact.payload.jsonSchema as Record<string, unknown>, envelope({ source: ['not-a-pointer'] })).valid).toBe(false);
    expect(validator.validate(artifact.payload.jsonSchema as Record<string, unknown>, envelope({ source: ['/status', '/status'] })).valid).toBe(false);
    expect(validator.validate(artifact.payload.jsonSchema as Record<string, unknown>, envelope({ source: ['/status'], unknown: ['/no'] })).valid).toBe(false);
  });
});