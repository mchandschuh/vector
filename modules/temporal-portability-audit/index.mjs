/** Trusted non-SDLC fixture used by the Phase 03 temporal portability audit. */
const moduleId = 'temporal-portability-audit';
const version = '1.0.0';
const policies = [
  ['always', 'portableAlways'],
  ['untilInvalidated', 'portableUntil'],
  ['revalidate', 'portableRevalidate'],
  ['recompute', 'portableRecompute'],
  ['never', 'portableNever'],
];

export const vdbDomainModule = {
  apiVersion: 1,
  id: moduleId,
  version,
  describe: 'Synthetic non-SDLC temporal portability fixture.',
  commands: [{
    apiVersion: 1,
    name: 'temporal-portability-fixture',
    command: 'temporal-portability-fixture',
    describe: 'Confirm trusted synthetic temporal module runtime loading.',
    supportsCommandFile: true,
    builder: (yargs) => yargs,
    parse: () => ({}),
    run: async () => ({ moduleId, version, policies: policies.map(([policy]) => policy) }),
  }],
  schemas: [],
  relationshipDefinitions: policies.map(([carryPolicy, predicate]) => ({
    artifactPath: `schemas/definitions/relationships/${predicate}.definition.json`,
    definition: {
      logicalId: `relationship_temporal_portability_${carryPolicy}`,
      predicate,
      category: 'logical',
      storageMode: 'direct',
      carryPolicy,
      ownerModuleId: moduleId,
      ownerModuleVersion: version,
    },
  })),
  validators: [{ id: 'temporal-portability-audit.validator', moduleId, validateMutation: async () => [] }],
  auditProviders: [{ id: 'temporal-portability-audit.audit', audit: async () => [] }],
};