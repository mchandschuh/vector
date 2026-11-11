import type { ModuleRegistry } from '../modules/moduleRegistry.js';
import type { EvidenceApplicabilityDecision, EvidenceApplicabilityReason, EvidenceApplicabilityRequest } from './contracts.js';

/** Selects the exact trusted definition owner and returns deterministic generic applicability output. */
export class EvidenceApplicabilityService {
  constructor(private readonly modules: ModuleRegistry) {}
  async evaluate(request: EvidenceApplicabilityRequest): Promise<EvidenceApplicabilityDecision> {
    const owner = request.assertion.definition; const loaded = this.modules.get(owner.moduleId);
    if (!loaded || loaded.module.version !== owner.moduleVersion) return unavailable(owner, 'APPLICABILITY_OWNER_UNAVAILABLE', 'The assertion definition owner is unavailable or version-mismatched.');
    const providers = (loaded.module.applicabilityProviders ?? []).filter((provider) => provider.policyId.trim()).sort((left, right) => left.policyId.localeCompare(right.policyId));
    if (providers.length !== 1) return unavailable(owner, providers.length ? 'APPLICABILITY_PROVIDER_AMBIGUOUS' : 'APPLICABILITY_PROVIDER_UNAVAILABLE', providers.length ? 'The owner module contributed more than one applicability provider.' : 'The owner module did not contribute an applicability provider.');
    const decision = await providers[0].evaluate(request);
    return Object.freeze({ state: decision.state, reasons: Object.freeze(normalizeReasons(decision.reasons)), evaluatedBy: Object.freeze({ moduleId: owner.moduleId, moduleVersion: owner.moduleVersion, policyId: providers[0].policyId }) });
  }
}
function unavailable(owner: EvidenceApplicabilityRequest['assertion']['definition'], code: string, message: string): EvidenceApplicabilityDecision { return Object.freeze({ state: 'unverifiable', reasons: Object.freeze([{ code, message, refs: Object.freeze([`${owner.namespace}/${owner.definitionLogicalId}@${owner.definitionVersion}`]) }]), evaluatedBy: Object.freeze({ moduleId: owner.moduleId, moduleVersion: owner.moduleVersion, policyId: 'unavailable' }) }); }
function normalizeReasons(reasons: readonly EvidenceApplicabilityReason[]): readonly EvidenceApplicabilityReason[] { return [...reasons].map((reason) => Object.freeze({ code: reason.code, message: reason.message, refs: Object.freeze([...reason.refs].sort()) })).sort((left, right) => left.code.localeCompare(right.code) || left.message.localeCompare(right.message) || left.refs.join('\u0000').localeCompare(right.refs.join('\u0000'))); }