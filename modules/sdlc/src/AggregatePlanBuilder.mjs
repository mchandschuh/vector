import { createHash } from 'node:crypto';

const OP_ORDER = Object.freeze({ 'create-record': 0, 'create-relationship': 1, 'create-assertion': 2, 'update-record': 3 });
const AUTHORITY_NON_GOALS = Object.freeze(['approval', 'acceptance', 'finalization', 'execution', 'evidence', 'Workflow dispatch']);

export function buildAggregatePlan(validated, namespace) {
  if (!validated || typeof validated !== 'object' || !namespace?.trim()) throw new Error('Aggregate plan requires validated input and namespace.');
  const plan = validated.aggregateKind === 'repository-bootstrap'
    ? repositoryPlan(validated.input, namespace)
    : validated.aggregateKind === 'feature-create-batch'
      ? featureBatchPlan(validated.input, namespace)
      : featurePlan(validated.input, namespace);
  const operations = [...plan.operations].sort(compareOperations);
  const normalizedPlan = Object.freeze({ operations: Object.freeze(operations) });
  const fingerprint = `sha256:${createHash('sha256').update(canonicalJson({ aggregateKind: validated.aggregateKind, operations })).digest('hex')}`;
  const preview = Object.freeze({
    operations: Object.freeze(operations.map(previewOperation)),
    dependencies: Object.freeze(dependencies(operations)),
    physicalIds: 'unallocated',
    authorityNonGoals: AUTHORITY_NON_GOALS,
  });
  return Object.freeze({ aggregateKind: validated.aggregateKind, plan: normalizedPlan, fingerprint, preview });
}

function repositoryPlan(input, namespace) {
  const operations = [{ op: 'create-record', ref: 'repository', input: { namespace, logicalType: 'repository', logicalId: input.repository.logicalId, title: input.repository.title, payload: input.repository.payload } }];
  if (input.product) operations.push({ op: 'create-record', ref: 'product', input: { namespace, logicalType: 'product', logicalId: input.product.logicalId, title: input.product.title, payload: bindProductRepository(input.product.payload, 'repository') } });
  return { operations };
}

function featurePlan(input, namespace) {
  const operations = [{ op: 'create-record', ref: 'feature', input: { namespace, logicalType: 'feature', logicalId: input.feature.logicalId, title: input.feature.title, payload: input.feature.payload } }];
  const requirements = [...input.requirements].sort((left, right) => left.logicalId.localeCompare(right.logicalId));
  requirements.forEach((requirement, index) => operations.push({ op: 'create-record', ref: `requirement_${index}`, input: { namespace, logicalType: 'requirement', logicalId: requirement.logicalId, title: requirement.title, payload: requirement.payload } }));
  operations.push({ op: 'create-relationship', ref: 'product_contains_feature', input: { namespace, predicate: 'contains', category: 'logical', source: input.productRef, target: { ref: 'feature' }, actorId: 'aggregate-plan', reason: 'Feature aggregate membership.' } });
  requirements.forEach((_requirement, index) => operations.push({ op: 'create-relationship', ref: `feature_contains_requirement_${index}`, input: { namespace, predicate: 'contains', category: 'logical', source: { ref: 'feature' }, target: { ref: `requirement_${index}` }, actorId: 'aggregate-plan', reason: 'Feature aggregate requirement membership.' } }));
  return { operations };
}

function featureBatchPlan(input, namespace) {
  const operations = [];
  for (const child of input.features) {
    const childId = aliasPart(child.feature.logicalId);
    const childPlan = featurePlan(child, namespace);
    for (const operation of childPlan.operations) {
      operations.push({ ...operation, ref: `feature_${childId}_${operation.ref}`, input: rewritePlanRefs(operation.input, childId) });
    }
  }
  return { operations };
}

function rewritePlanRefs(value, childId) {
  if (Array.isArray(value)) return value.map((item) => rewritePlanRefs(item, childId));
  if (!value || typeof value !== 'object') return value;
  const object = value;
  if (typeof object.ref === 'string' && Object.keys(object).length === 1) return { ref: `feature_${childId}_${object.ref}` };
  if (typeof object.$planRef === 'string' && Object.keys(object).length === 1) return { $planRef: `feature_${childId}_${object.$planRef}` };
  return Object.fromEntries(Object.entries(object).map(([key, child]) => [key, rewritePlanRefs(child, childId)]));
}

function aliasPart(value) {
  const readable = value.replace(/[^A-Za-z0-9]+/gu, '_').replace(/^_+|_+$/gu, '').toLowerCase() || 'feature';
  return `${readable}_${createHash('sha256').update(value).digest('hex').slice(0, 8)}`;
}

function bindProductRepository(payload, repositoryAlias) {
  const product = structuredClone(payload);
  if (product.productBoundary?.repositoryDisposition?.state === 'bound' && product.productBoundary.repositoryDisposition.repository?.$planRef === repositoryAlias) product.productBoundary.repositoryDisposition.repository = { $planRef: repositoryAlias };
  return product;
}

function compareOperations(left, right) { const op = (OP_ORDER[left.op] ?? 99) - (OP_ORDER[right.op] ?? 99); return op || left.ref.localeCompare(right.ref); }
function previewOperation(operation) {
  if (operation.op === 'create-record') return { ref: operation.ref, op: operation.op, dependsOn: payloadDependencies(operation.input.payload), effect: { kind: 'record', namespace: operation.input.namespace, logicalType: operation.input.logicalType, logicalId: operation.input.logicalId, physicalIdentity: 'unallocated' } };
  if (operation.op === 'create-relationship') return { ref: operation.ref, op: operation.op, dependsOn: refsDependencies(operation.input), effect: { kind: 'relationship', namespace: operation.input.namespace, logicalType: 'relationship', logicalId: operation.ref, physicalIdentity: 'unallocated', predicate: operation.input.predicate, source: refLabel(operation.input.source), target: refLabel(operation.input.target) } };
  return { ref: operation.ref, op: operation.op, dependsOn: [], effect: { kind: 'relationship', namespace: '', logicalType: operation.op, logicalId: operation.ref, physicalIdentity: 'unallocated' } };
}
function payloadDependencies(value, dependencies = []) { if (Array.isArray(value)) value.forEach((item) => payloadDependencies(item, dependencies)); else if (value && typeof value === 'object') { if (Object.keys(value).length === 1 && typeof value.$planRef === 'string') dependencies.push(value.$planRef); else Object.values(value).forEach((item) => payloadDependencies(item, dependencies)); } return [...new Set(dependencies)].sort(); }
function refsDependencies(input) { return [input.source, input.target, ...(input.evidenceRefs ?? []), ...(input.snapshotRef ? [input.snapshotRef] : [])].filter((ref) => ref && typeof ref === 'object' && typeof ref.ref === 'string').map((ref) => ref.ref).sort(); }
function dependencies(operations) { return operations.flatMap((operation) => previewOperation(operation).dependsOn.map((to) => ({ from: operation.ref, to, kind: 'symbolic-reference' }))).sort((left, right) => `${left.from}:${left.to}`.localeCompare(`${right.from}:${right.to}`)); }
function refLabel(ref) { return ref?.ref ?? `${ref?.namespace}:${ref?.logicalId}`; }
function canonicalJson(value) { if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value); if (typeof value === 'number') return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; if (value && typeof value === 'object') return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`; throw new Error('Aggregate plan contains a non-JSON value.'); }

export { AUTHORITY_NON_GOALS };