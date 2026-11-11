import { createHash } from 'node:crypto';

export const SDLC_FOCUSED_ROLE_VERSION = '1.0.0';

export const sdlcFocusedRoleProviders = Object.freeze({
  decomposer: Object.freeze({ id: 'sdlc.focused-decomposer', version: SDLC_FOCUSED_ROLE_VERSION, propose(input) { return proposal('decomposer', input); } }),
  explorer: Object.freeze({ id: 'sdlc.focused-design-explorer', version: SDLC_FOCUSED_ROLE_VERSION, propose(input) { return proposal('explorer', input); } }),
});

function proposal(role, input) {
  if (!isObject(input) || input.ready !== true) return reject('UPSTREAM_ELIGIBILITY_REQUIRED');
  if (!isObject(input.target) || !isObject(input.mapping) || !isObject(input.provenance)) return reject('ROLE_INPUT_INVALID');
  if (!exactRef(input.target) || !exactRef(input.target.repositoryRef) || !nonEmpty(input.target.branch)) return reject('EXACT_TARGET_SCOPE_REQUIRED');
  if (!Array.isArray(input.exactRefs) || input.exactRefs.length === 0 || input.exactRefs.some((ref) => !exactRef(ref))) return reject('EXACT_MAPPINGS_REQUIRED');
  if (!nonEmpty(input.provenance.producer) || !nonEmpty(input.provenance.version) || !digest(input.provenance.inputDigest)) return reject('PROVENANCE_INVALID');
  if (input.allocateCriteria === true || input.execute === true || input.accept === true || input.dispatch === true) return reject('ROLE_AUTHORITY_FORBIDDEN');
  const result = { role, providerVersion: SDLC_FOCUSED_ROLE_VERSION, status: 'proposal', target: input.target, exactRefs: Object.freeze(input.exactRefs), provenance: input.provenance, uncertainty: input.uncertainty ?? 'unspecified', handoffDigest: digest({ role, target: input.target, exactRefs: input.exactRefs, provenance: input.provenance }) };
  if (role === 'decomposer') {
    const successors = validateSuccessors(input.successors, input.target.repositoryRef);
    if (!successors.ok) return reject(successors.reason);
    if (input.executionPackageDraft !== undefined && !proposalDraft(input.executionPackageDraft)) return reject('EXECUTION_PACKAGE_DRAFT_AUTHORITY_FORBIDDEN');
    return Object.freeze({ ...result, successors: Object.freeze(successors.value), successorBatches: Object.freeze(successors.batches), executionPackageDraft: input.executionPackageDraft ?? null, authority: authority() });
  }
  return Object.freeze({ ...result, citations: Object.freeze(input.citations ?? []), questions: Object.freeze(input.questions ?? []), executionPackageSections: Object.freeze(input.executionPackageSections ?? []), authority: authority() });
}
function reject(reason) { return Object.freeze({ status: 'rejected', reasons: Object.freeze([reason]), authority: authority() }); }
function authority() { return Object.freeze({ canExecute: false, canDispatch: false, canAllocateCriteria: false, canAnswerHumanQuestion: false, canReview: false, canAccept: false, canClaimCoverage: false }); }
function validateSuccessors(successors, repositoryRef) {
  if (!Array.isArray(successors) || successors.length === 0) return { ok: false, reason: 'SUCCESSORS_REQUIRED' };
  const ids = new Set();
  for (const successor of successors) {
    if (!isObject(successor) || !nonEmpty(successor.id) || ids.has(successor.id)) return { ok: false, reason: 'SUCCESSOR_ID_INVALID' };
    ids.add(successor.id);
    if (!exactRef(successor.repositoryRef) || key(successor.repositoryRef) !== key(repositoryRef)) return { ok: false, reason: 'CROSS_REPOSITORY_UNSUPPORTED' };
    if (!Array.isArray(successor.exactRefs) || successor.exactRefs.length === 0 || successor.exactRefs.some((ref) => !exactRef(ref))) return { ok: false, reason: 'SUCCESSOR_PROVENANCE_INVALID' };
    if (!Array.isArray(successor.dependencyIds) || successor.dependencyIds.some((id) => !nonEmpty(id))) return { ok: false, reason: 'SUCCESSOR_DEPENDENCIES_INVALID' };
  }
  const graph = new Map(successors.map((successor) => [successor.id, successor.dependencyIds]));
  if ([...graph.values()].some((dependencies) => dependencies.some((dependency) => !graph.has(dependency)))) return { ok: false, reason: 'SUCCESSOR_DEPENDENCY_UNKNOWN' };
  const visiting = new Set(); const visited = new Set();
  function cycle(id) { if (visiting.has(id)) return true; if (visited.has(id)) return false; visiting.add(id); for (const dependency of graph.get(id)) if (cycle(dependency)) return true; visiting.delete(id); visited.add(id); return false; }
  if ([...graph.keys()].some(cycle)) return { ok: false, reason: 'SUCCESSOR_DEPENDENCY_CYCLE' };
  const value = successors.map((successor) => Object.freeze({ ...successor, dependencyIds: Object.freeze([...successor.dependencyIds]), exactRefs: Object.freeze([...successor.exactRefs]) }));
  const batches = []; for (let index = 0; index < value.length; index += 20) batches.push(Object.freeze(value.slice(index, index + 20)));
  return { ok: true, value, batches: Object.freeze(batches) };
}
function proposalDraft(value) { return isObject(value) && value.finalized !== true && value.executionEvidence !== true && value.dispatch !== true && value.acceptance !== true && Array.isArray(value.instructions) && value.instructions.length > 0 && value.instructions.every(nonEmpty); }
function exactRef(value) { return isObject(value) && nonEmpty(value.namespace) && nonEmpty(value.logicalId) && nonEmpty(value.recordId) && Number.isInteger(value.version) && value.version > 0; }
function key(value) { return `${value.namespace}\u0000${value.logicalId}\u0000${value.recordId}\u0000${value.version}`; }
function digest(value) { return typeof value === 'string' && /^sha256:[0-9a-f]{64}$/.test(value) ? value : `sha256:${createHash('sha256').update(JSON.stringify(value)).digest('hex')}`; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }