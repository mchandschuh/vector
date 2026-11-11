import { createHash } from 'node:crypto';

export const SDLC_ELIGIBLE_SCOPED_WORK_CONTEXT_PROVIDER_ID = 'sdlc.eligible-scoped-work';
export const SDLC_ELIGIBLE_SCOPED_WORK_CONTEXT_PROVIDER_VERSION = '1.0.0';

/** Bounded implementor handoff context for an exact eligible-scoped-work target. */
export const sdlcEligibleScopedWorkContextProvider = Object.freeze({
  providerId: SDLC_ELIGIBLE_SCOPED_WORK_CONTEXT_PROVIDER_ID,
  version: SDLC_ELIGIBLE_SCOPED_WORK_CONTEXT_PROVIDER_VERSION,
  async compileContext(target, records) {
    const work = await records.getExact(target.target);
    const input = work?.payload?.extensions?.['sdlc.eligible-scoped-work'];
    if (!work || work.logicalType !== 'work-item' || !validInput(input)) return result('unverifiable', target);
    const refs = [target.target, input.scope.repository, input.policy, ...input.gates.flatMap((gate) => gate.refs)];
    const resolved = await Promise.all(refs.map((ref) => records.getExact(ref)));
    if (resolved.some((record) => !record)) return result('unverifiable', target);
    return Object.freeze({
      status: 'compiled',
      target,
      packageRef: target.target,
      policyRef: input.policy,
      inputRefs: Object.freeze(refs),
      inputDigest: digest({ target: target.target, refs }),
      selectionWatermark: digest(resolved.map((record) => ({ ref: record.ref, logicalType: record.logicalType }))),
      compiler: Object.freeze({ id: 'sdlc-eligible-scoped-work-context', version: SDLC_ELIGIBLE_SCOPED_WORK_CONTEXT_PROVIDER_VERSION }),
      sections: Object.freeze([
        section('role', 10, true, `Implement the exact selected ${input.executionRequirement?.profileId ?? 'scoped-work'} package without claiming evidence authority.`, [target.target]),
        section('scope', 20, true, `repository=${input.scope.repository.logicalId}; branch=${input.scope.branch}; owner=${input.owner.kind}:${input.owner.id}`, [input.scope.repository]),
        section('gates', 30, true, input.gates.map((gate) => `${gate.id}=${gate.refs.map((ref) => `${ref.logicalId}@${ref.recordId}`).join(',')}`).join('\n'), input.gates.flatMap((gate) => gate.refs)),
      ]),
      omissions: Object.freeze([]),
      inference: Object.freeze([]),
    });
  },
});

function result(status, target) {
  return Object.freeze({ status, target, packageRef: target.target, policyRef: target.target, inputRefs: Object.freeze([]), inputDigest: digest({ status, target: target.target }), selectionWatermark: 'unavailable', compiler: Object.freeze({ id: 'sdlc-eligible-scoped-work-context', version: SDLC_ELIGIBLE_SCOPED_WORK_CONTEXT_PROVIDER_VERSION }), sections: Object.freeze([]), omissions: Object.freeze([{ sectionId: 'eligible-scoped-work-context', reasonCode: 'EXACT_INPUT_UNRESOLVABLE' }]), inference: Object.freeze([]) });
}
function section(sectionId, order, required, content, sourceRefs) { return Object.freeze({ sectionId, order, required, content, sourceRefs: Object.freeze(sourceRefs) }); }
function validInput(input) { return Boolean(input?.owner?.kind && input.owner.id && input.scope?.repository && input.scope.branch && input.policy && Array.isArray(input.gates) && input.gates.length > 0 && input.gates.every((gate) => gate.id && Array.isArray(gate.refs) && gate.refs.length > 0) && input.executionRequirement?.profileId && Number.isInteger(input.executionRequirement.profileDeclarationVersion)); }
function digest(value) { return `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`; }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([name, item]) => `${JSON.stringify(name)}:${canonical(item)}`).join(',')}}`; }