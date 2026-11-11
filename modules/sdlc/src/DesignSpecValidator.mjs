const forbiddenAuthorityFields = new Set(['ready', 'validated', 'approved', 'current', 'designStrategyReady', 'executionAuthorized', 'workflowEligible', 'dispatchEligible', 'evidence']);

export function validateDesignSpecPayload(payload) {
  const violations = [];
  if (!object(payload)) return [violation('PAYLOAD_INVALID', 'Design-spec payload must be a structured object.')];
  if (payload.lifecycle !== 'proposed') violations.push(violation('LIFECYCLE_NOT_PROPOSED', 'P9-60 accepts proposed design specifications only; current design requires later named-human finalization.'));
  for (const key of Object.keys(payload)) if (forbiddenAuthorityFields.has(key)) violations.push(violation('AUTHORITY_FIELD_FORBIDDEN', `Design-spec payload cannot claim '${key}' authority.`, { field: key }));

  const ids = new Map();
  const register = (kind, value) => {
    if (!value?.id) return;
    if (ids.has(value.id)) violations.push(violation('DUPLICATE_ELEMENT_ID', `Nested design ID '${value.id}' is not unique.`, { id: value.id, firstKind: ids.get(value.id), duplicateKind: kind }));
    else ids.set(value.id, kind);
  };
  if (payload.systemBoundary) register('boundary', payload.systemBoundary);
  for (const [kind, values] of collections(payload)) for (const value of values) register(kind, value);
  for (const machine of array(payload.stateMachines)) {
    const states = new Set(array(machine.states).map((state) => state.id));
    if (machine.initialStateId && !states.has(machine.initialStateId)) violations.push(violation('INITIAL_STATE_UNRESOLVED', `State machine '${machine.id}' initial state '${machine.initialStateId}' is unresolved.`, { machineId: machine.id, stateId: machine.initialStateId }));
    for (const transition of array(machine.transitions)) {
      if (!states.has(transition.sourceStateId)) violations.push(violation('TRANSITION_SOURCE_UNRESOLVED', `Transition '${transition.id}' source '${transition.sourceStateId}' is unresolved.`, { transitionId: transition.id }));
      if (!states.has(transition.targetStateId)) violations.push(violation('TRANSITION_TARGET_UNRESOLVED', `Transition '${transition.id}' target '${transition.targetStateId}' is unresolved.`, { transitionId: transition.id }));
    }
  }

  const resolve = (reference, owner, field) => {
    if (reference?.id && !ids.has(reference.id)) violations.push(violation('ELEMENT_REFERENCE_UNRESOLVED', `${owner} ${field} reference '${reference.id}' is unresolved.`, { owner, field, id: reference.id }));
  };
  for (const flow of array(payload.flows)) { resolve(flow.source, `Flow '${flow.id}'`, 'source'); resolve(flow.target, `Flow '${flow.id}'`, 'target'); }
  for (const view of array(payload.views)) for (const ref of array(view.coveredElements)) resolve(ref, `View '${view.id}'`, 'coveredElements');
  for (const scenario of array(payload.qualityScenarios)) for (const ref of array(scenario.affectedElements)) resolve(ref, `Quality scenario '${scenario.id}'`, 'affectedElements');
  for (const obligation of array(payload.obligations)) for (const ref of array(obligation.affectedElements)) resolve(ref, `Obligation '${obligation.id}'`, 'affectedElements');
  for (const failure of array(payload.failures)) for (const ref of array(failure.affectedElements)) resolve(ref, `Failure '${failure.id}'`, 'affectedElements');
  for (const item of array(payload.observability)) for (const ref of array(item.affectedElements)) resolve(ref, `Observability '${item.id}'`, 'affectedElements');
  for (const mapping of array(payload.traceability)) for (const ref of array(mapping.designElements)) resolve(ref, `Trace mapping '${mapping.id}'`, 'designElements');
  for (const machine of array(payload.stateMachines)) resolve(machine.subjectElement, `State machine '${machine.id}'`, 'subjectElement');
  for (const iface of array(payload.interfaces)) {
    resolve(iface.ownerElement, `Interface '${iface.id}'`, 'ownerElement');
    for (const ref of array(iface.consumerElements)) resolve(ref, `Interface '${iface.id}'`, 'consumerElements');
  }
  const components = array(payload.components);
  const componentIds = new Set(components.map((component) => component.id));
  const responsibilityOwners = new Map();
  const dataOwners = new Map();
  for (const component of components) {
    if (!component?.id) continue;
    if (!component.responsibility || !String(component.responsibility).trim()) violations.push(violation('COMPONENT_RESPONSIBILITY_MISSING', `Component '${component.id}' requires a bounded responsibility.`));
    const responsibilityKey = String(component.responsibility ?? '').trim().toLocaleLowerCase();
    if (responsibilityKey && responsibilityOwners.has(responsibilityKey)) violations.push(violation('COMPONENT_RESPONSIBILITY_OVERLAP', `Components '${responsibilityOwners.get(responsibilityKey)}' and '${component.id}' claim overlapping responsibility.`));
    else if (responsibilityKey) responsibilityOwners.set(responsibilityKey, component.id);
    for (const dataId of array(component.ownedDataIds)) {
      if (dataOwners.has(dataId)) violations.push(violation('COMPONENT_DATA_OWNERSHIP_OVERLAP', `Components '${dataOwners.get(dataId)}' and '${component.id}' both own data '${dataId}'.`));
      else dataOwners.set(dataId, component.id);
    }
    for (const dependencyId of array(component.dependencyIds)) if (!componentIds.has(dependencyId)) violations.push(violation('COMPONENT_DEPENDENCY_UNRESOLVED', `Component '${component.id}' dependency '${dependencyId}' is unresolved.`, { componentId: component.id, dependencyId }));
  }
  const dependencyState = new Map();
  const dependencyStack = [];
  const visit = (id) => {
    const state = dependencyState.get(id);
    if (state === 'active') {
      const start = dependencyStack.indexOf(id);
      const cycle = [...dependencyStack.slice(start), id];
      violations.push(violation('COMPONENT_DEPENDENCY_CYCLE', `Component dependency cycle detected: ${cycle.join(' -> ')}.`, { cycle }));
      return;
    }
    if (state === 'done') return;
    dependencyState.set(id, 'active'); dependencyStack.push(id);
    for (const dependencyId of array(components.find((component) => component.id === id)?.dependencyIds)) if (componentIds.has(dependencyId)) visit(dependencyId);
    dependencyStack.pop(); dependencyState.set(id, 'done');
  };
  for (const component of components) visit(component.id);

  return violations.sort((left, right) => left.code.localeCompare(right.code) || JSON.stringify(left.details ?? {}).localeCompare(JSON.stringify(right.details ?? {})));
}

export const designSpecValidator = {
  id: 'sdlc.design-spec-integrity', moduleId: 'sdlc', appliesTo: { logicalTypes: ['design-spec'], operations: ['record-create', 'record-update'] },
  async validateMutation(_context, mutation) {
    const payload = mutation?.record?.payload ?? mutation?.record?.candidate?.payload ?? mutation?.record?.input?.payload;
    return validateDesignSpecPayload(payload);
  },
};

function collections(payload) {
  return [
    ['concern', array(payload.concerns)], ['actor', array(payload.actors)], ['externalSystem', array(payload.externalSystems)], ['flow', array(payload.flows)],
    ['component', array(payload.components)], ['dataEntity', array(payload.dataEntities)], ['view', array(payload.views)], ['interface', array(payload.interfaces)],
    ['stateMachine', array(payload.stateMachines)], ['qualityScenario', array(payload.qualityScenarios)], ['obligation', array(payload.obligations)],
    ['failure', array(payload.failures)], ['observability', array(payload.observability)], ['traceMapping', array(payload.traceability)],
  ];
}
function violation(reason, message, details) { return { severity: 'error', code: `SDLC_DESIGN_SPEC_${reason}`, message, ownerModuleId: 'sdlc', ruleId: `sdlc.design-spec.${reason.toLowerCase().replaceAll('_', '-')}`, ...(details ? { details } : {}) }; }
function array(value) { return Array.isArray(value) ? value : []; }
function object(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }