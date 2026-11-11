import { createHash } from 'node:crypto';
import {
  getEligibilityExtension,
  SDLC_ELIGIBLE_SCOPED_WORK_PROVIDER_ID,
  SDLC_ELIGIBLE_SCOPED_WORK_PROVIDER_VERSION,
} from './SdlcEligibleScopedWorkTargetProvider.mjs';

const dependencies = new Map();
const staleTargets = new Set();
/** Pure U1 evaluator. It reports eligibility and never grants execution or acceptance authority. */
export const sdlcEligibleScopedWorkReadinessProvider = Object.freeze({
  providerId: SDLC_ELIGIBLE_SCOPED_WORK_PROVIDER_ID,
  version: SDLC_ELIGIBLE_SCOPED_WORK_PROVIDER_VERSION,

  async evaluateReadiness(target, records) {
    const work = await records.getExact(target.target);
    const input = getEligibilityExtension(work?.payload);
    if (!work || work.logicalType !== 'work-item') {
      return decision(target, 'unverifiable', [target.target], [{ code: 'TARGET_UNRESOLVABLE', refs: [target.target] }]);
    }
    if (!input) {
      return decision(target, 'blocked', [target.target], [{ code: 'RAW_INTENT_NOT_ELIGIBLE', refs: [target.target] }]);
    }
    if (!validInput(input)) {
      return decision(target, 'unverifiable', [target.target], [{ code: 'SCOPED_WORK_INPUT_INVALID', refs: [target.target] }]);
    }

    const inputRefs = uniqueRefs([
      target.target,
      input.scope.repository,
      input.policy,
      ...input.gates.flatMap((gate) => gate.refs),
    ]);
    const resolved = await Promise.all(inputRefs.map((ref) => records.getExact(ref)));
    const missing = inputRefs.filter((_, index) => !resolved[index]);
    if (missing.length > 0) {
      return decision(target, 'unverifiable', inputRefs, [{ code: 'EXACT_INPUT_UNRESOLVABLE', refs: missing }]);
    }

    const byRef = new Map(resolved.map((record) => [key(record.ref), record]));
    const policy = byRef.get(key(input.policy));
    if (!policy || policy.logicalType !== 'execution-policy-profile' || !validPolicy(policy.payload, input.gates)) {
      return decision(target, 'unverifiable', inputRefs, [{ code: 'POLICY_INVALID', refs: [input.policy] }]);
    }
    const reasons = [];
    let hasStaleGate = false;
    for (const gate of input.gates) {
      const policyGate = policy.payload.eligibility.gates.find((candidate) => candidate.id === gate.id);
      for (const ref of gate.refs) {
        const record = byRef.get(key(ref));
        if (!policyGate || !record || record.logicalType !== policyGate.logicalType) {
          reasons.push({ code: `${gate.id.toUpperCase()}_INPUT_TYPE_INVALID`, refs: [ref] });
          continue;
        }
        const state = readinessState(record.payload);
        if (state.current !== true) {
          reasons.push({ code: `${gate.id.toUpperCase()}_STALE`, refs: [ref] });
          hasStaleGate = true;
        } else if (state.state !== 'ready') {
          reasons.push({ code: `${gate.id.toUpperCase()}_NOT_READY`, refs: [ref] });
        }
        if (state.authorized !== true) {
          reasons.push({ code: `${gate.id.toUpperCase()}_NOT_AUTHORIZED`, refs: [ref] });
        }
        if (state.ownerId !== input.owner.id || state.ownerKind !== input.owner.kind
          || !sameRef(state.repository, input.scope.repository)
          || state.branch !== input.scope.branch) {
          reasons.push({ code: `${gate.id.toUpperCase()}_OWNER_SCOPE_MISMATCH`, refs: [ref] });
        }
      }
    }

    if (!records.listIncoming) {
      return decision(target, 'unverifiable', inputRefs, [{ code: 'CHILD_QUESTION_READ_UNAVAILABLE', refs: [target.target] }], policy);
    }
    const children = (await records.listIncoming(target.target)).filter((edge) => edge.predicate === 'clarifies');
    const childRefs = children.map((edge) => edge.ref);
    const childRecords = await Promise.all(childRefs.map((ref) => records.getExact(ref)));
    const missingChildren = childRefs.filter((_, index) => !childRecords[index]);
    if (missingChildren.length > 0) {
      return decision(target, 'unverifiable', [...inputRefs, ...childRefs], [{ code: 'CHILD_QUESTION_UNRESOLVABLE', refs: missingChildren }], policy);
    }
    if (policy.payload.eligibility.childQuestions.requireAllAnswered) {
      childRecords.forEach((record, index) => {
        if (record.logicalType !== 'clarification-request') {
          reasons.push({ code: 'CHILD_QUESTION_TYPE_INVALID', refs: [childRefs[index]] });
          return;
        }
        for (const question of record.payload?.questions ?? []) {
          if (question.state === 'open') reasons.push({ code: 'CHILD_QUESTION_UNANSWERED', refs: [childRefs[index]] });
        }
      });
    }

    const evaluationRefs = uniqueRefs([...inputRefs, ...childRefs]);
    dependencies.set(key(target.target), evaluationRefs);
    if (staleTargets.has(key(target.target))) {
      return decision(target, 'stale', evaluationRefs, [{ code: 'CITED_INPUT_CHANGED', refs: evaluationRefs }], policy);
    }
    const orderedReasons = orderReasons(reasons);
    if (orderedReasons.length > 0) {
      return decision(target, hasStaleGate ? 'stale' : 'blocked', evaluationRefs, orderedReasons, policy);
    }
    const outcome = policy.payload.eligibility.allowAutoDispatch === true
      ? 'auto-dispatch'
      : 'needs-human-approval';
    return decision(target, outcome, evaluationRefs, [], policy, {
      priority: 0,
      tieBreaker: `${target.target.namespace}:${target.target.logicalId}:${target.target.recordId}:${target.target.version}`,
    });
  },

  async findDirtyTargets(notification) {
    const changed = new Set(notification.changedRefs.map(key));
    const targets = [];
    for (const [targetKey, refs] of dependencies) {
      if (refs.some((ref) => changed.has(key(ref)))) {
        staleTargets.add(targetKey);
        targets.push(parseKey(targetKey));
      }
    }
    return sortRefs(targets);
  },
});

function decision(target, outcome, refs, reasons, policyRecord, schedulingHint) {
  const policy = validPolicy(policyRecord?.payload) ? policyRecord.payload : {};
  return Object.freeze({
    target,
    outcome,
    inputDigest: digest({ target: target.target, refs: uniqueRefs(refs), policy: policyRecord?.ref ?? null }),
    policy: Object.freeze({
      id: String(policy.policyId ?? 'unverifiable'),
      version: String(policyRecord?.ref?.version ?? 'unverifiable'),
    }),
    evaluator: Object.freeze({
      id: String(policy.evaluator?.id ?? 'sdlc.eligible-scoped-work'),
      version: String(policy.evaluator?.version ?? '1'),
    }),
    reasons: Object.freeze(orderReasons(reasons).map((reason) => Object.freeze({
      code: reason.code,
      refs: Object.freeze(sortRefs(reason.refs)),
    }))),
    ...(target.executionRequirement ? { executionRequirement: Object.freeze({ ...target.executionRequirement }) } : {}),
    ...(schedulingHint ? { schedulingHint: Object.freeze(schedulingHint) } : {}),
  });
}

function validInput(input) {
  return validOwner(input.owner) && validScope(input.scope) && validGates(input.gates) && validRef(input.policy);
}

function validGates(value) {
  return Array.isArray(value) && value.length > 0 && value.every((gate) => isObject(gate)
    && nonEmpty(gate.id) && Array.isArray(gate.refs) && gate.refs.length > 0
    && gate.refs.every(validRef));
}

function validOwner(value) {
  return isObject(value) && ['human', 'team', 'service'].includes(value.kind)
    && nonEmpty(value.id);
}

function validScope(value) {
  return isObject(value) && validRef(value.repository) && nonEmpty(value.branch);
}

function validPolicy(payload, gates) {
  return isObject(payload) && nonEmpty(payload.policyId) && isObject(payload.evaluator)
    && nonEmpty(payload.evaluator.id) && nonEmpty(payload.evaluator.version)
    && isObject(payload.eligibility) && typeof payload.eligibility.allowAutoDispatch === 'boolean'
    && Array.isArray(payload.eligibility.gates)
    && (gates === undefined || (payload.eligibility.gates.length === gates.length
      && gates.every((gate, index) => payload.eligibility.gates[index]?.id === gate.id
        && nonEmpty(payload.eligibility.gates[index]?.logicalType))))
    && isObject(payload.eligibility.childQuestions)
    && typeof payload.eligibility.childQuestions.requireAllAnswered === 'boolean';
}

function readinessState(payload) {
  const value = isObject(payload) ? payload.readiness : null;
  return {
    state: value?.state,
    current: value?.current,
    authorized: value?.authorized,
    ownerId: value?.owner?.id,
    ownerKind: value?.owner?.kind,
    repository: value?.scope?.repository,
    branch: value?.scope?.branch,
  };
}

function orderReasons(reasons) {
  const order = new Map([
    ['REQUIREMENTS', 0], ['ARCHITECTURE', 1], ['TESTSTRATEGY', 2], ['CHILD_QUESTION', 3],
  ]);
  return [...reasons].sort((left, right) => {
    const leftKey = `${reasonRank(left.code, order)}:${left.code}:${left.refs.map(key).sort().join('|')}`;
    const rightKey = `${reasonRank(right.code, order)}:${right.code}:${right.refs.map(key).sort().join('|')}`;
    return leftKey.localeCompare(rightKey);
  });
}

function reasonRank(code, order) {
  for (const [prefix, rank] of order) if (code.startsWith(prefix)) return String(rank).padStart(2, '0');
  return '99';
}

function uniqueRefs(refs) {
  return sortRefs(refs.filter(validRef)).filter((ref, index, all) => index === 0 || key(ref) !== key(all[index - 1]));
}

function sortRefs(refs) { return [...refs].sort((left, right) => key(left).localeCompare(key(right))); }
function validRef(value) { return isObject(value) && nonEmpty(value.namespace) && nonEmpty(value.logicalId) && nonEmpty(value.recordId) && Number.isInteger(value.version) && value.version > 0; }
function sameRef(left, right) { return validRef(left) && validRef(right) && key(left) === key(right); }
function key(ref) { return `${ref.namespace}\u0000${ref.logicalId}\u0000${ref.recordId}\u0000${ref.version}`; }
function parseKey(value) { const [namespace, logicalId, recordId, version] = value.split('\u0000'); return Object.freeze({ namespace, logicalId, recordId, version: Number(version) }); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function digest(value) { return `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`; }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([name, item]) => `${JSON.stringify(name)}:${canonical(item)}`).join(',')}}`; }
