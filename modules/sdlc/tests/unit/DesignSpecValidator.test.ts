import { describe, expect, it, vi } from 'vitest';
import { designSpecValidator, validateDesignSpecPayload } from '../../src/DesignSpecValidator.mjs';
import { vdbDomainModule } from '../../index.mjs';

const ref = (kind: string, id: string) => ({ kind, id });
const base = () => ({
  lifecycle: 'proposed',
  actors: [{ id: 'ACT-user' }], externalSystems: [], concerns: [],
  components: [{ id: 'CMP-api', name: 'API', responsibility: 'Serve API requests.', ownedDataIds: [], providedInterfaceIds: [], requiredInterfaceIds: [], dependencyIds: [], failureBehavior: 'Return bounded errors.', observabilityIds: [], requirementRefs: [], obligationRefs: [], sourceRefs: [] }], dataEntities: [], views: [],
  flows: [{ id: 'FLOW-request', source: ref('actor', 'ACT-user'), target: ref('component', 'CMP-api') }],
  interfaces: [], qualityScenarios: [], obligations: [], failures: [], observability: [], traceability: [],
  stateMachines: [{ id: 'SM-order', subjectElement: ref('component', 'CMP-api'), initialStateId: 'STATE-new', states: [{ id: 'STATE-new' }, { id: 'STATE-paid' }], transitions: [{ id: 'TRANS-pay', sourceStateId: 'STATE-new', targetStateId: 'STATE-paid' }] }],
});

describe('P9-60 design-spec integrity validator', () => {
  it('accepts a proposal with unique IDs and resolved references', () => {
    expect(validateDesignSpecPayload(base())).toEqual([]);
  });

  it('rejects authority claims, duplicate IDs, dangling elements, and invalid state references in deterministic order', () => {
    const payload: any = base();
    payload.lifecycle = 'current'; payload.ready = true;
    payload.components.push({ id: 'ACT-user' });
    payload.flows[0].target = ref('component', 'CMP-missing');
    payload.stateMachines[0].initialStateId = 'STATE-missing';
    payload.stateMachines[0].transitions[0].targetStateId = 'STATE-other';
    const first = validateDesignSpecPayload(payload);
    const repeated = validateDesignSpecPayload(structuredClone(payload));
    expect(repeated).toEqual(first);
    expect(first.map((item: any) => item.code)).toEqual([...first.map((item: any) => item.code)].sort());
    expect(first).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'SDLC_DESIGN_SPEC_AUTHORITY_FIELD_FORBIDDEN' }),
      expect.objectContaining({ code: 'SDLC_DESIGN_SPEC_DUPLICATE_ELEMENT_ID' }),
      expect.objectContaining({ code: 'SDLC_DESIGN_SPEC_ELEMENT_REFERENCE_UNRESOLVED' }),
      expect.objectContaining({ code: 'SDLC_DESIGN_SPEC_INITIAL_STATE_UNRESOLVED' }),
      expect.objectContaining({ code: 'SDLC_DESIGN_SPEC_LIFECYCLE_NOT_PROPOSED' }),
      expect.objectContaining({ code: 'SDLC_DESIGN_SPEC_TRANSITION_TARGET_UNRESOLVED' }),
    ]));
  });

  it('registers only for design-spec create/update and does not use the transaction facade', async () => {
    expect(vdbDomainModule.validators).toContain(designSpecValidator);
    expect(designSpecValidator.appliesTo).toEqual({ logicalTypes: ['design-spec'], operations: ['record-create', 'record-update'] });
    const context = { getRecord: vi.fn(), listRelationships: vi.fn(), listAssertions: vi.fn() };
    await expect(designSpecValidator.validateMutation(context, { record: { payload: base() } })).resolves.toEqual([]);
    expect(context.getRecord).not.toHaveBeenCalled();
  });

  it('rejects unresolved dependencies, cycles, and overlapping responsibility/data ownership deterministically', () => {
    const payload: any = base();
    payload.components.push({ ...payload.components[0], id: 'CMP-worker', responsibility: 'Serve API requests.', ownedDataIds: ['DATA-orders'], dependencyIds: ['CMP-missing'] });
    payload.components[0].ownedDataIds = ['DATA-orders'];
    const violations = validateDesignSpecPayload(payload);
    expect(violations.map((item: any) => item.code)).toEqual(expect.arrayContaining([
      'SDLC_DESIGN_SPEC_COMPONENT_DATA_OWNERSHIP_OVERLAP',
      'SDLC_DESIGN_SPEC_COMPONENT_DEPENDENCY_UNRESOLVED',
      'SDLC_DESIGN_SPEC_COMPONENT_RESPONSIBILITY_OVERLAP',
    ]));
    payload.components[0].dependencyIds = ['CMP-worker'];
    payload.components[1].dependencyIds = ['CMP-api'];
    expect(validateDesignSpecPayload(payload)).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'SDLC_DESIGN_SPEC_COMPONENT_DEPENDENCY_CYCLE' })]));
  });
});