import { validateDesignSpecPayload } from './DesignSpecValidator.mjs';
import { ArchitectureReadyService } from './ArchitectureReadyService.mjs';
import {
  canonicalProductDesignDigest,
  designStrategyReadyEvaluator,
  designStrategyReadyPolicy,
  exactProductDesignRef,
  normalizeProductDesignStrategyReadyInput,
  ProductDesignStrategyReadyError,
  sameProductDesignRef,
} from './ProductDesignStrategyReadyContract.mjs';

const DESIGN_REQUIRED_SECTIONS = [
  ['systemBoundary', 'SYSTEM_BOUNDARY_MISSING'],
  ['components', 'COMPONENTS_MISSING'],
  ['interfaces', 'INTERFACES_MISSING'],
  ['stateMachines', 'STATE_BEHAVIOR_MISSING'],
  ['failures', 'FAILURE_BEHAVIOR_MISSING'],
  ['observability', 'OBSERVABILITY_MISSING'],
];

export class ProductDesignStrategyReadyService {
  constructor(records, relationships) {
    this.records = records;
    this.relationships = relationships;
    this.architectureReady = new ArchitectureReadyService(records, relationships);
  }

  async evaluate(input) {
    const normalized = normalizeProductDesignStrategyReadyInput(input);
    const product = await this.currentExact(normalized.productRef, 'product', 'PRODUCT');
    const architecture = await this.architectureReady.evaluate({ productRef: normalized.productRef });
    const design = await this.findCurrentDesign(product);
    const blockers = [];
    const warnings = [];

    if (architecture.status !== 'ready') {
      blockers.push(...architecture.blockers.map((reason) => ({
        group: 'architecture', code: `ARCHITECTURE_${reason.code}`, message: reason.message, ref: reason.ref,
      })));
    }

    if (!design) {
      blockers.push({ group: 'design', code: 'DESIGN_SPEC_MISSING', message: 'No current proposed design-spec is bound to the exact product.', ref: normalized.productRef });
    } else {
      const designRef = ref(design);
      if (!sameProductDesignRef(design.payload?.product, normalized.productRef)) {
        blockers.push({ group: 'design', code: 'DESIGN_PRODUCT_MISMATCH', message: 'Current design-spec is not bound to the exact product.', ref: designRef });
      }
      for (const [field, code] of DESIGN_REQUIRED_SECTIONS) {
        if (field === 'systemBoundary' ? !isObject(design.payload?.[field]) : !Array.isArray(design.payload?.[field]) || design.payload[field].length === 0) {
          blockers.push({ group: 'design', code, message: `Design-spec lacks required ${field} detail.`, ref: designRef });
        }
      }
      const violations = validateDesignSpecPayload(design.payload);
      for (const violation of violations) {
        blockers.push({ group: 'design', code: `DESIGN_${violation.code.replace(/^SDLC_DESIGN_SPEC_/, '')}`, message: violation.message, ref: designRef });
      }
      if ((design.payload?.unresolvedIssueRefs ?? []).length > 0) {
        blockers.push({ group: 'design', code: 'DESIGN_UNRESOLVED_ISSUES', message: 'Design-spec retains unresolved issue references.', ref: designRef });
      }
      const obligations = Array.isArray(design.payload?.obligations) ? design.payload.obligations : [];
      for (const obligation of obligations) {
        if (!obligation.id || !Array.isArray(obligation.sourceRefs) || obligation.sourceRefs.length === 0
          || !Array.isArray(obligation.affectedElements) || obligation.affectedElements.length === 0
          || !isObject(obligation.owner) || !['human', 'policy'].includes(obligation.owner.kind)) {
          blockers.push({ group: 'obligations', code: 'OBLIGATION_MAPPING_INVALID', message: 'Design obligation lacks exact sources, affected elements, or named human/policy owner.', ref: designRef });
        }
      }
      if (obligations.length === 0) {
        blockers.push({ group: 'obligations', code: 'OBLIGATIONS_MISSING', message: 'No required security, privacy, or operability obligations are mapped into the design-spec.', ref: designRef });
      }
    }

    const orderedBlockers = blockers.sort(compareReasons).map(({ group, ...reason }) => reason);
    const orderedWarnings = warnings.sort(compareReasons).map(({ group, ...reason }) => reason);
    const designRef = design ? ref(design) : null;
    const citations = {
      product: ref(product),
      architectureReady: {
        status: architecture.status,
        inputDigest: architecture.inputDigest,
        citations: architecture.citations,
        governingPolicy: architecture.governingPolicy,
        evaluator: architecture.evaluator,
      },
      designSpec: designRef,
      designSpecDigest: design ? canonicalProductDesignDigest(design.payload) : null,
      obligations: design?.payload?.obligations ?? [],
      policy: designStrategyReadyPolicy,
      evaluator: designStrategyReadyEvaluator,
    };
    const ready = orderedBlockers.length === 0;
    return deepFreeze({
      status: ready ? 'ready' : 'not-ready',
      gate: 'design-strategy-ready',
      blockers: orderedBlockers,
      warnings: orderedWarnings,
      citations,
      inputDigest: canonicalProductDesignDigest({ citations, blockers: orderedBlockers, warnings: orderedWarnings }),
      governingPolicy: designStrategyReadyPolicy,
      evaluator: designStrategyReadyEvaluator,
      authoritative: false,
      persistent: false,
      repositoryBinding: false,
      workflowEligible: false,
      dispatchEligible: false,
      testStrategyReady: false,
      implementationPlanned: false,
      executionAuthorized: false,
      executionEvidence: false,
      riskAccepted: false,
      architectureSelected: false,
      repoLess: true,
    });
  }

  async findCurrentDesign(product) {
    const listed = await this.records.list({ namespace: product.namespace, logicalType: 'design-spec', limit: 100, offset: 0 });
    const candidates = [];
    for (const record of listed.records ?? []) {
      const history = await this.records.getHistory(record.logicalId, product.namespace);
      const current = history.find((entry) => entry.isCurrent);
      if (current?.payload?.lifecycle === 'proposed' && sameProductDesignRef(current.payload.product, ref(product))) candidates.push(current);
    }
    return candidates.sort((left, right) => ref(right).logicalId.localeCompare(ref(left).logicalId))[0] ?? null;
  }

  async currentExact(expected, logicalType, prefix) {
    const history = await this.records.getHistory(expected.logicalId, expected.namespace);
    const current = history.find((entry) => entry.isCurrent);
    if (!current || !sameProductDesignRef(ref(current), expected)) throw new ProductDesignStrategyReadyError(`${prefix}_STALE`, `Exact ${prefix.toLowerCase()} ref is missing or not current.`);
    if (logicalType && current.logicalType !== logicalType) throw new ProductDesignStrategyReadyError(`${prefix}_TYPE_INVALID`, `Exact ${prefix.toLowerCase()} ref must identify ${logicalType}.`);
    return current;
  }
}

function ref(record) { return { namespace: record.namespace, logicalId: record.logicalId, recordId: record.currentRecordId ?? record.recordId, version: record.currentVersion ?? record.version }; }
function compareReasons(left, right) { return (left.group ?? '').localeCompare(right.group ?? '') || left.code.localeCompare(right.code) || JSON.stringify(left.ref ?? {}).localeCompare(JSON.stringify(right.ref ?? {})); }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function deepFreeze(value) { if (value && typeof value === 'object' && !Object.isFrozen(value)) { for (const child of Object.values(value)) deepFreeze(child); Object.freeze(value); } return value; }