import { describe, expect, it } from 'vitest';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';
import { featureAggregateInputSchema, normalizeFeatureAggregateInput } from '../../src/FeatureAggregatePolicy.mjs';

const ref = (logicalType = 'product') => ({ namespace: 'team', logicalId: `${logicalType}.portal`, recordId: `${logicalType}-v1`, version: 1 });
const base = () => ({ productRef: ref(), membershipPredicate: 'contains', feature: { logicalId: 'feature.portal', title: 'Portal', payload: { status: 'draft' } }, requirements: [{ logicalId: 'requirement.portal', title: 'Portal works', payload: { kind: 'functional', status: 'draft', acceptanceCriteria: [{ id: 'AC-portal', statement: 'Portal works.' }], invariants: [{ id: 'INV-1', statement: 'No unsafe access.' }] } }] });

describe('SDLC feature aggregate policy', () => {
  it('requires exact product identity and fixes feature membership to contains', () => {
    expect(normalizeFeatureAggregateInput(base(), 'team')).toMatchObject({ productRef: ref(), membershipPredicate: 'contains', requirements: [{ logicalId: 'requirement.portal' }] });
    const validator = new SchemaValidator();
    validator.assertCompilable(featureAggregateInputSchema);
    expect(validator.validate(featureAggregateInputSchema, base()).valid).toBe(true);
    for (const example of featureAggregateInputSchema['x-negativeExamples']) expect(validator.validate(featureAggregateInputSchema, example.data).valid).toBe(false);
  });

  it('rejects feature-as-product, decomposes membership, and legacy feature productBoundary input', () => {
    expect(() => normalizeFeatureAggregateInput({ ...base(), productRef: { ...ref('feature'), logicalType: 'feature' } }, 'team')).toThrowError(expect.objectContaining({ reasonCode: 'UNKNOWN_FIELD' }));
    expect(() => normalizeFeatureAggregateInput({ ...base(), membershipPredicate: 'decomposes' }, 'team')).toThrowError(expect.objectContaining({ reasonCode: 'MEMBERSHIP_PREDICATE_INVALID' }));
    expect(() => normalizeFeatureAggregateInput({ ...base(), feature: { ...base().feature, payload: { productBoundary: {} } } }, 'team')).toThrowError(expect.objectContaining({ reasonCode: 'FEATURE_PRODUCT_BOUNDARY_FORBIDDEN' }));
  });

  it('keeps invariants nested under requirements rather than inventing record references', () => {
    const normalized = normalizeFeatureAggregateInput(base(), 'team');
    expect(normalized.requirements[0].payload.invariants[0]).toEqual({ id: 'INV-1', statement: 'No unsafe access.' });
    expect(normalized.requirements[0]).not.toHaveProperty('invariantRefs');
  });

  it('rejects missing installed requirement fields and duplicate nested identities', () => {
    const missing = base();
    delete missing.requirements[0].payload.acceptanceCriteria;
    expect(() => normalizeFeatureAggregateInput(missing, 'team')).toThrowError(expect.objectContaining({ reasonCode: 'REQUIREMENT_SCHEMA_INVALID' }));
    const duplicateCriteria = base();
    duplicateCriteria.requirements[0].payload.acceptanceCriteria.push({ id: 'AC-portal', statement: 'Duplicate.' });
    expect(() => normalizeFeatureAggregateInput(duplicateCriteria, 'team')).toThrowError(expect.objectContaining({ reasonCode: 'DUPLICATE_CRITERION_ID' }));
    const duplicateIds = base();
    duplicateIds.requirements.push({ ...duplicateIds.requirements[0], title: 'Duplicate requirement' });
    expect(() => normalizeFeatureAggregateInput(duplicateIds, 'team')).toThrowError(expect.objectContaining({ reasonCode: 'DUPLICATE_LOGICAL_ID' }));
  });
});