import type { MutationPlan, VdbDomainModule } from '../../../../src/core/contracts/index.js';

/** Synthetic third-party-style module used only by the module-contract audit. */
export const alphaDomainModule: VdbDomainModule = {
  apiVersion: 1,
  id: 'audit-alpha',
  version: '1.0.0',
  describe: 'Audit fixture domain module with every generic contribution slot.',
  commands: [{
    apiVersion: 1,
    name: 'audit-alpha',
    command: 'audit-alpha',
    describe: 'Fixture command.',
    supportsCommandFile: true,
    builder: (yargs) => yargs,
    parse: () => ({}),
    run: async () => ({ fixture: 'alpha' }),
  }, {
    apiVersion: 1,
    name: 'audit-alpha observe',
    command: 'audit-alpha observe',
    describe: 'Submit a generic record-plus-assertion observation plan.',
    supportsCommandFile: true,
    builder: (yargs) => yargs,
    parse: () => ({}),
    run: async (_input, context) => {
      const plan: MutationPlan = {
        idempotency: { namespace: context.namespace, sourceAuthority: 'audit-alpha-fixture', key: 'observe-v1' },
        operations: [{
          op: 'create-record', ref: 'observation', input: { namespace: context.namespace, logicalType: 'audit-alpha-thing', logicalId: 'audit-alpha-observation', content: 'Synthetic observation.' },
        }, {
          op: 'create-assertion', ref: 'supports', input: {
            namespace: context.namespace, predicate: 'auditAlphaSupports', category: 'evidentiary', source: { ref: 'observation' }, target: { namespace: context.namespace, logicalId: 'audit-alpha-target', recordId: 'rec_audit_alpha_target_v1', version: 1 },
            definition: { kind: 'namespace-exact', namespace: context.namespace, definitionLogicalId: 'relationship_audit_alpha_supports', definitionVersion: 1, moduleId: 'audit-alpha', moduleVersion: '1.0.0' }, actor: { kind: 'service', id: 'audit-alpha-fixture' },
          },
        }],
      };
      return context.mutationPlans.execute(plan);
    },
  }],
  schemas: [{
    logicalId: 'schema_audit_alpha_thing',
    targetLogicalType: 'audit-alpha-thing',
    title: 'Audit alpha thing schema',
    summary: 'Schema contribution used solely by the module contract audit.',
    content: 'No production module loader discovers this fixture.',
    jsonSchema: { type: 'object' },
    artifactPath: 'schemas/alpha-thing.schema.json',
    moduleId: 'audit-alpha',
    moduleVersion: '1.0.0',
    metadata: { fixture: true },
  }],
  relationshipDefinitions: [{
    definition: { logicalId: 'relationship_audit_alpha_depends_on', predicate: 'auditAlphaDependsOn', category: 'logical', carryPolicy: 'untilInvalidated', ownerModuleId: 'audit-alpha', ownerModuleVersion: '1.0.0' },
    artifactPath: 'schemas/alpha-depends-on.json',
  }, {
    definition: { logicalId: 'relationship_audit_alpha_supports', predicate: 'auditAlphaSupports', category: 'evidentiary', storageMode: 'asserted', carryPolicy: 'never', ownerModuleId: 'audit-alpha', ownerModuleVersion: '1.0.0' },
    artifactPath: 'schemas/alpha-supports.json',
  }, {
    definition: { logicalId: 'relationship_audit_alpha_consumes', predicate: 'auditAlphaConsumes', category: 'logical', storageMode: 'asserted', carryPolicy: 'never', crossNamespace: 'allow', ownerModuleId: 'audit-alpha', ownerModuleVersion: '1.0.0' },
    artifactPath: 'schemas/alpha-consumes.json',
  }],
  validators: [{ id: 'audit-alpha.validator', moduleId: 'audit-alpha', validateMutation: async () => [] }],
  auditProviders: [{ id: 'audit-alpha.audit', audit: async () => [] }],
  applicabilityProviders: [{
    policyId: 'audit-alpha-applicability-v1',
    evaluate: async () => ({ state: 'eligible', reasons: [] }),
  }],
};
