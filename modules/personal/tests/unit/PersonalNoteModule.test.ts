import { describe, expect, it } from 'vitest';
import { vdbDomainModule } from '../../index.mjs';

describe('personal note module', () => {
  it('contributes exactly one normalized note schema and no other domain surface', () => {
    expect(vdbDomainModule).toMatchObject({
      apiVersion: 1,
      id: 'personal',
      version: '1.0.0',
      commands: [],
      relationshipDefinitions: [],
    });
    expect(vdbDomainModule.schemas).toHaveLength(1);
    expect(vdbDomainModule.schemas[0]).toMatchObject({
      logicalId: 'schema_personal_note',
      targetLogicalType: 'note',
      moduleId: 'personal',
      moduleVersion: '1.0.0',
    });
    expect(vdbDomainModule).not.toHaveProperty('validators');
    expect(vdbDomainModule).not.toHaveProperty('workflowTargetProviders');
    expect(vdbDomainModule).not.toHaveProperty('agentWorkDefinitions');
  });
});