import { describe, expect, it } from 'vitest';
import { vdbDomainModule } from '../../index.mjs';

describe('habits relationship definitions', () => {
  it('restricts score and observation edges to their declared endpoint types', () => {
    expect(vdbDomainModule.relationshipDefinitions).toEqual(expect.arrayContaining([
      expect.objectContaining({
        definition: expect.objectContaining({
          predicate: 'scoreFor',
          inversePredicate: 'hasScore',
          source: { allowedLogicalTypes: ['habit-score'] },
          target: { allowedLogicalTypes: ['habit'] },
          cardinality: { source: 'one', target: 'many', ruleId: 'habits.scoreFor.cardinality' },
          crossNamespace: 'deny',
        }),
      }),
      expect.objectContaining({
        definition: expect.objectContaining({
          predicate: 'observationOf',
          inversePredicate: 'hasObservation',
          source: { allowedLogicalTypes: ['habit-observation'] },
          target: { allowedLogicalTypes: ['habit'] },
          cardinality: { source: 'one', target: 'many', ruleId: 'habits.observationOf.cardinality' },
          crossNamespace: 'deny',
        }),
      }),
    ]));
  });
});