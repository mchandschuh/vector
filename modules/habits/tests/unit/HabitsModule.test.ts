import { describe, expect, it } from 'vitest';
import { vdbDomainModule } from '../../index.mjs';

describe('habits domain module', () => {
  it('publishes the first-pass schemas, policies, and nested command family', () => {
    expect(vdbDomainModule).toMatchObject({
      apiVersion: 1,
      id: 'habits',
      version: '1.0.0',
      commands: [],
    });
    expect(vdbDomainModule.schemas.map((schema) => schema.targetLogicalType)).toEqual([
      'habit',
      'habit-score',
      'habit-observation',
    ]);
    expect(vdbDomainModule.relationshipDefinitions.map(({ definition }) => definition.predicate)).toEqual([
      'scoreFor',
      'observationOf',
    ]);
    expect(vdbDomainModule.createCommands!().map((command) => command.name)).toEqual([
      'habits add',
      'habits list',
      'habits score',
      'habits note',
    ]);
  });
});