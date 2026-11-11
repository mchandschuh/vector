import { createHash } from 'node:crypto';

export const SDLC_CLARIFICATION_CONTEXT_PROVIDER_ID = 'sdlc.clarification-target';
export const SDLC_CLARIFICATION_CONTEXT_PROVIDER_VERSION = '1.0.0';

/**
 * Selects a bounded clarification-author handoff before question persistence.
 * The generic Workflow compiler performs redaction/rendering and stores only a
 * safe bundle receipt; this provider never mutates records or workflow state.
 */
export const sdlcClarificationWorkflowContextProvider = Object.freeze({
  providerId: SDLC_CLARIFICATION_CONTEXT_PROVIDER_ID,
  version: SDLC_CLARIFICATION_CONTEXT_PROVIDER_VERSION,
  async compileContext(target, records) {
    const work = await records.getExact(target.target);
    const input = work?.payload?.extensions?.['sdlc.clarification-workflow'];
    if (!work || work.logicalType !== 'work-item' || input?.phase !== 'pre-question' || !validInput(input)) return result('unverifiable', target);
    const refs = [target.target, input.requirement, input.repository, input.attempt, input.wait, input.executionRequirement.profile];
    const resolved = await Promise.all(refs.map((ref) => records.getExact(ref)));
    if (resolved.some((record) => !record)) return result('unverifiable', target);
    const inputDigest = digest({ target: target.target, refs, phase: input.phase });
    return Object.freeze({
      status: 'compiled',
      target,
      packageRef: target.target,
      policyRef: input.requirement,
      inputRefs: Object.freeze(refs),
      inputDigest,
      selectionWatermark: digest(resolved.map((record) => ({ ref: record.ref, logicalType: record.logicalType }))),
      compiler: Object.freeze({ id: 'sdlc-clarification-context', version: SDLC_CLARIFICATION_CONTEXT_PROVIDER_VERSION }),
      sections: Object.freeze([
        section('role', 10, true, 'Ask exactly one bounded language question for the intended human answerer.', [input.executionRequirement.profile]),
        section('scope', 20, true, `command=${work.title ?? target.target.logicalId}; branch=${input.branch}; repository=${input.repository.logicalId}`, [target.target, input.repository]),
        section('question-policy', 30, true, `supported-languages=${input.languagePolicy.selected}; aliases=${input.languagePolicy.aliases.join(',')}`, [input.requirement]),
        section('wait-contract', 40, true, `wait=${input.wait.logicalId}; attempt=${input.attempt.logicalId}; answerer=${input.intendedAnswerer.kind}:${input.intendedAnswerer.id}`, [input.wait, input.attempt]),
      ]),
      omissions: Object.freeze([]),
      inference: Object.freeze([]),
    });
  },
});

function result(status, target) {
  return Object.freeze({ status, target, packageRef: target.target, policyRef: target.target, inputRefs: Object.freeze([]), inputDigest: digest({ status, target: target.target }), selectionWatermark: 'unavailable', compiler: Object.freeze({ id: 'sdlc-clarification-context', version: SDLC_CLARIFICATION_CONTEXT_PROVIDER_VERSION }), sections: Object.freeze([]), omissions: Object.freeze([{ sectionId: 'clarification-context', reasonCode: 'EXACT_INPUT_UNRESOLVABLE' }]), inference: Object.freeze([]) });
}
function section(sectionId, order, required, content, sourceRefs) { return Object.freeze({ sectionId, order, required, content, sourceRefs: Object.freeze(sourceRefs) }); }
function validInput(input) { return Boolean(input?.workItem && input?.requirement && input?.repository && input?.attempt && input?.wait && input?.executionRequirement?.profile && input.phase === 'pre-question' && input.branch && input.intendedAnswerer?.kind === 'human' && input.intendedAnswerer.id && input.languagePolicy?.selected && Array.isArray(input.languagePolicy.aliases) && input.languagePolicy.aliases.length > 0); }
function digest(value) { return `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`; }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([name, item]) => `${JSON.stringify(name)}:${canonical(item)}`).join(',')}}`; }