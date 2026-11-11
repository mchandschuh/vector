import { evaluateRequirementsReady } from './RequirementsReadyContract.mjs';
import {
  architectureReadyEvaluator, architectureReadyPolicy, architectureRefKey, canonicalArchitectureDigest,
  exactArchitectureRef, normalizeArchitectureReadyInput, sameArchitectureRef, sortedUniqueRefs,
  validateArchitectureReadyIdentity, requirementsReadyEvaluatorIdentity, requirementsReadyPolicyIdentity,
  ArchitectureReadyContractError,
} from './ArchitectureReadyContract.mjs';

const DRIVER_EXTENSION = 'sdlc.architecture-drivers';
const PROPOSAL_EXTENSION = 'sdlc.architecture-decision-proposal';
const FINALIZATION_EXTENSION = 'sdlc.architecture-selection-finalization';
const REQUIREMENT_FINALIZATION_EXTENSION = 'sdlc.requirement-finalization';
const ISSUE_KINDS = new Set(['assumption', 'ambiguity', 'contradiction']);
const TERMINAL_ISSUES = new Set(['resolved', 'rejected', 'superseded']);
const RISK_DISPOSITION = Object.freeze({
  'low-risk': 'continue',
  unclassified: 'remain-unclassified',
  'privacy-sensitive': 'require-human-review',
  'security-sensitive': 'require-human-review',
  'high-impact': 'require-human-review',
  'operationally-critical': 'require-human-review',
});
const BLOCKER_GROUP = Object.freeze({
  product: 0, requirements: 1, issueRisk: 2, drivers: 3, decisions: 4, spikes: 5,
});
const REQUIREMENTS_READINESS_POLICY = Object.freeze({
  id: 'phase09-requirements-ready',
  version: '1.0.0',
  digest: canonicalArchitectureDigest({ id: 'phase09-requirements-ready', version: '1.0.0', rule: 'current product, approved requirements and criteria, exact planning issues, P9-21 continue only' }),
});
const REQUIREMENTS_READINESS_EVALUATOR = Object.freeze({
  id: 'sdlc.requirements-ready',
  version: '1.0.0',
  digest: canonicalArchitectureDigest('sdlc.requirements-ready@1.0.0: evaluateRequirementsReady closed exact input; canonical digest and deterministic blockers/warnings'),
});

export class ArchitectureReadyService {
  constructor(records, relationships) {
    if (!records || typeof records.list !== 'function' || typeof records.getHistory !== 'function') {
      throw new ArchitectureReadyContractError('RECORDS_FACADE_REQUIRED', 'Architecture readiness requires generic current-record list and version-history read façades.');
    }
    if (!relationships || typeof relationships.listByRecord !== 'function') {
      throw new ArchitectureReadyContractError('RELATIONSHIPS_FACADE_REQUIRED', 'Architecture readiness requires the generic governed relationship read façade.');
    }
    this.records = records;
    this.relationships = relationships;
  }

  async evaluate(input) {
    const normalized = normalizeArchitectureReadyInput(input);
    const product = await this.currentExact(normalized.productRef, 'product', 'PRODUCT');
    const productRef = ref(product);
    const productRelationships = await this.relationships.listByRecord(product.logicalId, product.namespace);
    const productEdges = productRelationships.filter((edge) => edge.fromLogicalId === product.logicalId && edge.fromRecordId === productRef.recordId);
    const requirementsEdges = productEdges.filter((edge) => edge.relationshipType === 'decomposes' && edge.category === 'logical');
    const issueEdges = productEdges.filter((edge) => edge.relationshipType === 'contains' && edge.category === 'logical');

    const blockers = [];
    const warnings = [];
    const provenance = {
      product: { ref: productRef, boundary: product.payload?.productBoundary ?? null },
      relationships: productRelationships.map(edgeCitation).sort(compareCanonical),
      sourceRecords: [],
      governingPolicy: validateArchitectureReadyIdentity(architectureReadyPolicy, 'governingPolicy'),
      evaluator: validateArchitectureReadyIdentity(architectureReadyEvaluator, 'evaluator'),
    };
    if (!product.isCurrent || product.payload?.status !== 'active' || !product.payload?.productBoundary) {
      blockers.push(blocker('product', 'PRODUCT_STALE_OR_INACTIVE', 'Product boundary is not a current active product with a complete boundary.', productRef));
    }

    const requirementRefs = [];
    const requirementInputs = [];
    for (const edge of requirementsEdges) {
      const edgeRef = await this.endpointRef(edge, 'target');
      if (!edgeIsCurrent(edge) || !edgeRef) {
        blockers.push(blocker('requirements', 'REQUIREMENT_EDGE_STALE', 'A product requirement decomposition edge is stale, unresolved, or lacks exact endpoints.', edgeRef));
        continue;
      }
      let requirement;
      try { requirement = await this.currentExact(edgeRef, 'requirement', 'REQUIREMENT'); }
      catch (error) {
        if (!(error instanceof ArchitectureReadyContractError) || error.reasonCode !== 'REQUIREMENT_STALE') throw error;
        blockers.push(blocker('requirements', 'REQUIREMENT_EDGE_STALE', 'The exact requirement endpoint is missing or no longer current.', edgeRef));
        continue;
      }
      const finalization = requirement.payload?.extensions?.[REQUIREMENT_FINALIZATION_EXTENSION];
      const criteria = Array.isArray(requirement.payload?.acceptanceCriteria)
        ? requirement.payload.acceptanceCriteria.filter((criterion) => criterion && typeof criterion.id === 'string' && typeof criterion.statement === 'string').map((criterion) => ({ id: criterion.id, statement: criterion.statement }))
        : [];
      requirementRefs.push(ref(requirement));
      requirementInputs.push({ ref: ref(requirement), current: requirement.isCurrent === true, status: requirement.payload?.status === 'approved' && sameArchitectureRef(finalization?.product, productRef) ? 'finalized' : requirement.payload?.status, criteria });
      provenance.sourceRecords.push(recordCitation(requirement));
      if (requirement.payload?.status !== 'approved' || !sameArchitectureRef(finalization?.product, productRef)) {
        blockers.push(blocker('requirements', 'REQUIREMENT_NOT_FINALIZED_FOR_PRODUCT', 'Requirement is not approved/finalized for this exact current product boundary.', ref(requirement)));
      }
    }
    if (requirementsEdges.length === 0) blockers.push(blocker('requirements', 'PRODUCT_REQUIREMENTS_MISSING', 'Product has no exact governed decomposes edges to requirements.', productRef));
    requirementRefs.sort(compareRefs);

    const issueRefs = [];
    const issueInputs = [];
    const issueRecords = [];
    for (const edge of issueEdges) {
      const edgeRef = await this.endpointRef(edge, 'target');
      if (!edgeIsCurrent(edge) || !edgeRef) {
        blockers.push(blocker('issueRisk', 'PLANNING_ISSUE_EDGE_STALE', 'A product planning-issue contains edge is stale, unresolved, or lacks exact endpoints.', edgeRef));
        continue;
      }
      let issue;
      try { issue = await this.currentExact(edgeRef, 'planning-issue', 'PLANNING_ISSUE'); }
      catch (error) {
        if (!(error instanceof ArchitectureReadyContractError) || error.reasonCode !== 'PLANNING_ISSUE_STALE') throw error;
        blockers.push(blocker('issueRisk', 'PLANNING_ISSUE_EDGE_STALE', 'The exact planning-issue endpoint is missing or no longer current.', edgeRef));
        continue;
      }
      const issueProductRef = issue.payload?.product;
      if (!sameArchitectureRef(issueProductRef, productRef)) {
        blockers.push(blocker('issueRisk', 'PLANNING_ISSUE_PRODUCT_MISMATCH', 'Planning issue is not scoped to this exact product version.', ref(issue)));
        continue;
      }
      const kind = issue.payload?.kind;
      const materiality = issue.payload?.materiality === 'blocking' ? 'blocking' : issue.payload?.materiality === 'non-blocking' ? 'advisory' : 'invalid';
      const affectedGates = Array.isArray(issue.payload?.affectedGates) ? [...issue.payload.affectedGates].filter((gate) => typeof gate === 'string').sort() : [];
      issueRefs.push(ref(issue));
      issueRecords.push(issue);
      issueInputs.push({ ref: ref(issue), current: true, kind, state: issue.payload?.state, materiality, affectedGates });
      provenance.sourceRecords.push(recordCitation(issue));
      if (!ISSUE_KINDS.has(kind) || materiality === 'invalid' || !['active', 'review-required', 'expired', 'resolved', 'rejected', 'superseded'].includes(issue.payload?.state)) {
        blockers.push(blocker('issueRisk', 'PLANNING_ISSUE_INVALID', 'Current planning issue has an unsupported state, kind, or materiality.', ref(issue)));
      }
      if (!TERMINAL_ISSUES.has(issue.payload?.state) && (issue.payload?.affectedGates?.includes('architecture-ready') || issue.payload?.affectedGates?.includes('requirements-ready'))) {
        const issueReason = blocker('issueRisk', `ARCHITECTURE_ISSUE_${String(kind).toUpperCase()}_${String(issue.payload.state).toUpperCase()}`, 'Planning issue remains unresolved for architecture readiness.', ref(issue));
        if (materiality === 'blocking') blockers.push(issueReason);
        else warnings.push(warning('issueRisk', issueReason.code, issueReason.message, issueReason.ref));
      }
    }
    issueRefs.sort(compareRefs);

    const currentDecisions = await this.listCurrent('decision', product.namespace);
    const decisionHistory = await Promise.all(currentDecisions.map(async (current) => this.history(ref(current))));
    const allDecisionVersions = decisionHistory.flat();
    const allDriverRecords = allDecisionVersions.filter((record) => Array.isArray(record.payload?.extensions?.[DRIVER_EXTENSION]?.drivers));
    const currentDecisionRefs = new Set(currentDecisions.map((record) => architectureRefKey(ref(record))));
    const productInputRefs = [...requirementRefs, ...issueRefs];
    const productScopedProposals = allDecisionVersions.filter((record) => {
      const proposal = record.payload?.extensions?.[PROPOSAL_EXTENSION];
      const finalization = record.payload?.extensions?.[FINALIZATION_EXTENSION];
      const sourceRefs = [...(proposal?.sourceRefs ?? []), ...(finalization?.sourceRefs ?? [])].filter(isExactRef);
      return (isExactRef(finalization?.productRef) && sameArchitectureRef(finalization.productRef, productRef))
        || sourceRefs.some((source) => productInputRefs.some((productInput) => sameArchitectureRef(productInput, source)));
    });
    const citedDriverRefKeys = new Set(productScopedProposals.flatMap((record) => {
      const proposal = record.payload?.extensions?.[PROPOSAL_EXTENSION];
      const finalization = record.payload?.extensions?.[FINALIZATION_EXTENSION];
      return [...(proposal?.sourceRefs ?? []), ...(finalization?.sourceRefs ?? [])]
        .filter(isExactRef)
        .filter((source) => allDriverRecords.some((driver) => sameArchitectureRef(ref(driver), source)))
        .map(architectureRefKey);
    }));
    const driverRecords = allDriverRecords.filter((record) => currentDecisionRefs.has(architectureRefKey(ref(record)))
      && record.payload?.status !== 'accepted'
      && citedDriverRefKeys.has(architectureRefKey(ref(record))));
    const driverCitations = [];
    const driverSourceRefs = [];
    for (const driverRecord of driverRecords) {
      const decisionRef = ref(driverRecord);
      for (const driver of driverRecord.payload.extensions[DRIVER_EXTENSION].drivers) {
        if (!driver || typeof driver.id !== 'string' || !Array.isArray(driver.sources) || driver.sources.length === 0) {
          blockers.push(blocker('drivers', 'ARCHITECTURE_DRIVER_INVALID', 'Architecture driver record contains an invalid or source-free driver.', decisionRef));
          continue;
        }
        const sources = [];
        for (const source of driver.sources) {
          const sourceRef = exactArchitectureRef(source?.ref, 'driver.source.ref');
          const expectedType = source.kind === 'requirement' ? 'requirement' : source.kind === 'risk' ? 'planning-issue' : undefined;
          if (!expectedType) blockers.push(blocker('drivers', 'ARCHITECTURE_DRIVER_SOURCE_KIND_INVALID', 'Architecture driver source kind is not requirement or risk.', sourceRef));
          else if (expectedType === 'requirement' && !requirementRefs.some((candidate) => sameArchitectureRef(candidate, sourceRef))) blockers.push(blocker('drivers', 'ARCHITECTURE_DRIVER_REQUIREMENT_MISMATCH', 'Architecture driver cites a requirement outside the exact product requirement set.', sourceRef));
          else if (expectedType === 'planning-issue' && !issueRefs.some((candidate) => sameArchitectureRef(candidate, sourceRef))) blockers.push(blocker('drivers', 'ARCHITECTURE_DRIVER_RISK_MISMATCH', 'Architecture driver cites an issue outside the exact product issue set.', sourceRef));
          let sourceRecord;
          try { sourceRecord = await this.currentExact(sourceRef, expectedType, 'DRIVER_SOURCE'); }
          catch (error) {
            if (!(error instanceof ArchitectureReadyContractError) || !['DRIVER_SOURCE_STALE', 'DRIVER_SOURCE_TYPE_INVALID'].includes(error.reasonCode)) throw error;
            blockers.push(blocker('drivers', 'ARCHITECTURE_DRIVER_SOURCE_STALE', 'Architecture driver cites a missing, stale, or wrongly typed exact source.', sourceRef));
            continue;
          }
          sources.push({ kind: source.kind, ref: ref(sourceRecord) });
          driverSourceRefs.push(ref(sourceRecord));
        }
        driverCitations.push({ decision: decisionRef, driverId: driver.id, sources: sources.sort(compareCanonical) });
        provenance.sourceRecords.push(recordCitation(driverRecord));
      }
    }
    if (driverRecords.length === 0 || driverCitations.length === 0) blockers.push(blocker('drivers', 'ARCHITECTURE_DRIVERS_MISSING', 'Product has no current architecture-driver decision with exact sources.', productRef));
    driverCitations.sort(compareCanonical);
    const selectedDecisions = [];
    const proposedDecisions = [];
    for (const decision of currentDecisions) {
      const decisionRef = ref(decision);
      const finalization = decision.payload?.extensions?.[FINALIZATION_EXTENSION];
      const proposal = decision.payload?.extensions?.[PROPOSAL_EXTENSION];
      const sourceRefs = Array.isArray(finalization?.sourceRefs) ? finalization.sourceRefs.map((item) => exactArchitectureRef(item, 'decision.sourceRef')).sort(compareRefs) : [];
      const proposalSources = Array.isArray(proposal?.sourceRefs) ? proposal.sourceRefs.map((item) => exactArchitectureRef(item, 'proposal.sourceRef')).sort(compareRefs) : [];
      const productDomainRefs = [...requirementRefs, ...issueRefs, ...driverRecords.map(ref)];
      const linked = (isExactRef(finalization?.productRef) && sameArchitectureRef(finalization.productRef, productRef))
        || sourceRefs.some((source) => productDomainRefs.some((candidate) => sameArchitectureRef(candidate, source)))
        || proposalSources.some((source) => productDomainRefs.some((candidate) => sameArchitectureRef(candidate, source)));
      if (!linked) continue;
      provenance.sourceRecords.push(recordCitation(decision));
      const hasSelected = Array.isArray(decision.payload?.alternatives) && decision.payload.alternatives.some((alternative) => alternative?.outcome === 'selected');
      if (decision.payload?.status !== 'accepted' || !finalization || !hasSelected) {
        proposedDecisions.push(decisionRef);
        continue;
      }
      const predecessorRef = exactArchitectureRef(finalization.predecessor, 'finalization.predecessor');
      const proposalRef = exactArchitectureRef(finalization.proposalRef, 'finalization.proposalRef');
      let predecessor;
      try { predecessor = await this.currentOrHistoricalExact(predecessorRef, 'decision', 'DECISION_PREDECESSOR'); }
      catch (error) {
        if (!(error instanceof ArchitectureReadyContractError) || error.reasonCode !== 'DECISION_PREDECESSOR_INVALID') throw error;
        blockers.push(blocker('decisions', 'ARCHITECTURE_DECISION_PROVENANCE_CONFLICT', 'Accepted decision predecessor/proposal reference is missing or inconsistent.', decisionRef));
        continue;
      }
      const predecessorProposal = predecessor.payload?.extensions?.[PROPOSAL_EXTENSION];
      const predecessorDrivers = predecessor.payload?.extensions?.[DRIVER_EXTENSION]?.drivers;
      const selectedAlternatives = Array.isArray(decision.payload?.alternatives)
        ? decision.payload.alternatives.filter((alternative) => alternative?.outcome === 'selected') : [];
      const exactSourceSet = sameRefSets(sourceRefs, [...requirementRefs, ...issueRefs, ...driverRecords.map(ref)]);
      const proposalSourceSet = sameRefSets(proposalSources, sourceRefs);
      const selectedIdMatch = selectedAlternatives.length === 1
        && selectedAlternatives[0].id === finalization.selectedAlternativeId
        && finalization.selectedAlternativeId === predecessorProposal?.alternatives?.find((alternative) => alternative.id === finalization.selectedAlternativeId)?.id;
      const predecessorExact = sameArchitectureRef(proposalRef, predecessorRef)
        && predecessorRef.version + 1 === decision.version
        && predecessor.logicalId === decision.logicalId;
      const sameDrivers = canonicalArchitectureDigest(predecessorDrivers ?? []) === canonicalArchitectureDigest(decision.payload?.extensions?.[DRIVER_EXTENSION]?.drivers ?? []);
      const sameProposal = canonicalArchitectureDigest(predecessorProposal ?? {}) === canonicalArchitectureDigest(proposal ?? {});
      const finalizedDriverRefs = Array.isArray(predecessorProposal?.sourceRefs) ? predecessorProposal.sourceRefs.map((item) => exactArchitectureRef(item, 'proposal.sourceRef')).filter((source) => driverRecords.some((driver) => sameArchitectureRef(ref(driver), source))) : [];
      const requiredInputRefs = [...requirementRefs, ...issueRefs, ...finalizedDriverRefs];
      const exactFinalizedSources = sameRefSets(sourceRefs, requiredInputRefs) && sameRefSets(proposalSources, sourceRefs);
      if (!sameArchitectureRef(finalization.productRef, productRef) || !predecessorExact || !exactFinalizedSources || !selectedIdMatch || !sameDrivers || !sameProposal || proposal?.completeness !== 'complete') {
        blockers.push(blocker('decisions', 'ARCHITECTURE_DECISION_PROVENANCE_CONFLICT', 'Accepted decision, proposal, selected alternative, product, drivers, and exact source refs do not agree.', decisionRef));
        continue;
      }
      selectedDecisions.push({ record: decision, ref: decisionRef, finalization, proposal, selectedAlternative: predecessorProposal.alternatives.find((alternative) => alternative.id === finalization.selectedAlternativeId) });
    }

    if (proposedDecisions.length > 0) blockers.push(blocker('decisions', 'DECISION_NOT_SELECTED', 'A matching current architecture decision remains proposed or unselected.', proposedDecisions.sort(compareRefs)[0]));
    if (selectedDecisions.length === 0) blockers.push(blocker('decisions', 'ARCHITECTURE_DECISION_MISSING', 'No exact current accepted architecture decision selects an alternative for this product.', productRef));
    if (selectedDecisions.length > 1) blockers.push(blocker('decisions', 'ARCHITECTURE_DECISION_AMBIGUOUS', 'More than one current accepted architecture decision matches this product input set.', productRef));
    selectedDecisions.sort((left, right) => architectureRefKey(left.ref).localeCompare(architectureRefKey(right.ref)));

    const riskCitations = [];
    const spikeCitations = [];
    for (const selection of selectedDecisions) {
      const finalization = selection.finalization;
      const classification = finalization.riskClassification;
      const riskPolicy = finalization.riskPolicy;
        const riskSourceRefs = Array.isArray(finalization.sourceRefs)
          ? finalization.sourceRefs.filter((source) => isExactRef(source) && issueRefs.some((issueRef) => sameArchitectureRef(issueRef, source))).map((source) => exactArchitectureRef(source, 'risk.sourceRef'))
        : [];
      if (!Object.hasOwn(RISK_DISPOSITION, classification) || !riskPolicy || !nonEmpty(riskPolicy.id) || !nonEmpty(riskPolicy.version) || !/^sha256:[0-9a-f]{64}$/u.test(riskPolicy.digest ?? '') || !/^sha256:[0-9a-f]{64}$/u.test(finalization.riskPolicyDependencyDigest ?? '') || !riskSourceRefs.length) {
        blockers.push(blocker('issueRisk', 'RISK_PROVENANCE_INVALID', 'Selected decision lacks exact bounded P9-20/P9-21 classification, policy, dependency digest, or current risk sources.', selection.ref));
      } else {
        const disposition = RISK_DISPOSITION[classification];
        riskCitations.push({ decision: selection.ref, classification, disposition, policy: riskPolicy, dependencyDigest: finalization.riskPolicyDependencyDigest, sourceRefs: riskSourceRefs.sort(compareRefs) });
        if (disposition === 'remain-unclassified') blockers.push(blocker('issueRisk', 'RISK_UNCLASSIFIED', 'P9-21 keeps the selected product risk unclassified.', selection.ref));
        else if (disposition === 'require-human-review') blockers.push(blocker('issueRisk', 'RISK_REVIEW_REQUIRED', 'P9-21 requires human or policy review; P9-58 gate attribution is not risk acceptance.', selection.ref));
      }

      const proposalAlternative = selection.selectedAlternative;
      const requiredSpikes = Array.isArray(proposalAlternative?.requiredSpikes) ? [...new Set(proposalAlternative.requiredSpikes)].sort() : [];
      const spikeResults = Array.isArray(finalization.spikeResults) ? finalization.spikeResults : [];
      const actualSpikes = spikeResults.map((item) => item.spike).sort();
      if (!sameStringSets(requiredSpikes, actualSpikes)) {
        blockers.push(blocker('spikes', 'SPIKE_UNRESOLVED', 'Selected alternative does not have exactly one bounded reviewed result for every required spike.', selection.ref));
      }
      for (const spikeResult of spikeResults) {
        if (typeof spikeResult.spike !== 'string' || !nonEmpty(spikeResult.result) || !Array.isArray(spikeResult.sourceRefs) || spikeResult.sourceRefs.length === 0) {
          blockers.push(blocker('spikes', 'SPIKE_RESULT_INVALID', 'Required spike result is not a bounded reviewed outcome with exact sources.', selection.ref));
          continue;
        }
        const refs = [];
        for (const source of spikeResult.sourceRefs) {
          const sourceRef = exactArchitectureRef(source, 'spikeResult.sourceRef');
          try {
            const sourceRecord = await this.currentExact(sourceRef, undefined, 'SPIKE_SOURCE');
            refs.push(ref(sourceRecord));
            provenance.sourceRecords.push(recordCitation(sourceRecord));
          } catch (error) {
            if (!(error instanceof ArchitectureReadyContractError) || error.reasonCode !== 'SPIKE_SOURCE_STALE') throw error;
            blockers.push(blocker('spikes', 'SPIKE_SOURCE_STALE', 'A bounded spike outcome cites a missing or stale exact source.', sourceRef));
          }
        }
        if (refs.length === spikeResult.sourceRefs.length) spikeCitations.push({ decision: selection.ref, spike: spikeResult.spike, result: spikeResult.result, sourceRefs: refs.sort(compareRefs), evidenceKind: 'bounded-human-reviewed-outcome-not-execution-evidence' });
      }
    }

    const riskCitation = riskCitations.sort(compareCanonical)[0];
    const requirementsReady = evaluateRequirementsReady({
      product: { ref: productRef, current: product.isCurrent === true, status: product.payload?.status === 'active' ? 'active' : 'inactive' },
      requirements: requirementInputs,
      planningIssues: issueInputs,
      riskEvaluation: {
        status: 'evaluated', disposition: riskCitation?.disposition ?? 'remain-unclassified',
        classification: riskCitation?.classification ?? 'unclassified',
        policy: riskCitation ? identity(riskCitation.policy) : identity({ id: 'phase09-risk-policy-unresolved', version: '0', digest: 'sha256:' + '0'.repeat(64) }),
        dependencyDigest: riskCitation?.dependencyDigest ?? `sha256:${'0'.repeat(64)}`,
        authoritative: false, persistent: false,
      },
      governingPolicy: REQUIREMENTS_READINESS_POLICY,
      evaluator: REQUIREMENTS_READINESS_EVALUATOR,
    });
    provenance.sourceRecords.sort(compareCanonical);
    const citations = {
      product: productRef,
      requirements: requirementRefs,
      planningIssues: issueRefs,
      architectureDrivers: driverCitations,
      decisions: selectedDecisions.map((selection) => selection.ref),
      riskEvaluations: riskCitations.sort(compareCanonical),
      spikeResults: spikeCitations.sort(compareCanonical),
      governingPolicy: provenance.governingPolicy,
      evaluator: provenance.evaluator,
    };
    if (requirementsReady.status !== 'ready') {
      for (const reason of requirementsReady.blockers) blockers.push(blocker('requirements', `REQUIREMENTS_${reason.code}`, reason.message, reason.ref));
    }
    for (const reason of requirementsReady.warnings) warnings.push(warning('requirements', `REQUIREMENTS_${reason.code}`, reason.message, reason.ref));
    const orderedBlockers = orderReasons(blockers);
    const orderedWarnings = orderReasons(warnings);
    const digestInput = { provenance, citations, requirementsReady, blockers: orderedBlockers, warnings: orderedWarnings };
    const ready = orderedBlockers.length === 0 && requirementsReady.status === 'ready';
    return deepFreeze({
      status: ready ? 'ready' : 'not-ready', gate: 'architecture-ready', blockers: orderedBlockers, warnings: orderedWarnings,
      citations, requirementsReady, inputDigest: canonicalArchitectureDigest(digestInput),
      governingPolicy: provenance.governingPolicy, evaluator: provenance.evaluator,
      authoritative: false, persistent: false, repositoryBinding: false, workflowEligible: false,
      dispatchEligible: false, designComplete: false, testStrategyReady: false, implementationPlanned: false,
      executionAuthorized: false, executionEvidence: false, riskAccepted: false, spikesExecuted: false,
      repoLess: true,
    });
  }

  async listCurrent(logicalType, namespace) {
    const listed = [];
    let offset = 0;
    const limit = 100;
    while (true) {
      const page = await this.records.list({ namespace, logicalType, limit, offset });
      listed.push(...page.records);
      if (page.records.length < limit || listed.length >= page.total) break;
      offset += limit;
    }
    const records = [];
    for (const listedRecord of listed) {
      const history = await this.history({ namespace: listedRecord.namespace, logicalId: listedRecord.logicalId, recordId: '', version: 0 });
      const current = history.find((entry) => entry.isCurrent);
      if (current && current.logicalType === logicalType) records.push(current);
    }
    return records;
  }

  async currentExact(expected, logicalType, prefix) {
    const history = await this.history(expected);
    const current = history.find((entry) => entry.isCurrent);
    if (!current || !sameArchitectureRef(ref(current), expected)) throw new ArchitectureReadyContractError(`${prefix}_STALE`, `Exact ${prefix.toLowerCase()} ref is missing or not current.`);
    if (logicalType && current.logicalType !== logicalType) throw new ArchitectureReadyContractError(`${prefix}_TYPE_INVALID`, `Exact ${prefix.toLowerCase()} ref must identify ${logicalType}.`);
    return current;
  }

  async currentOrHistoricalExact(expected, logicalType, prefix) {
    const history = await this.history(expected);
    const record = history.find((entry) => sameArchitectureRef(ref(entry), expected));
    if (!record || record.logicalType !== logicalType) throw new ArchitectureReadyContractError(`${prefix}_INVALID`, `Exact ${prefix.toLowerCase()} ref does not resolve to the required historical version.`);
    return record;
  }

  async history(expected) {
    try { return await this.records.getHistory(expected.logicalId, expected.namespace); }
    catch (error) { if (error?.code === 'NOT_FOUND') return []; throw error; }
  }

  async endpointRef(edge, side) {
    const logicalId = side === 'source' ? edge.fromLogicalId : edge.toLogicalId;
    const recordId = side === 'source' ? edge.fromRecordId : edge.toRecordId;
    if (!logicalId || !recordId || !edge.namespace) return null;
      const history = await this.history({ namespace: edge.namespace, logicalId, recordId, version: 1 });
    const endpoint = history.find((entry) => entry.recordId === recordId);
    return endpoint ? ref(endpoint) : null;
  }
}

function identity(value) { return { id: value.id, version: value.version, digest: value.digest }; }
function ref(record) { return { namespace: record.namespace, logicalId: record.logicalId, recordId: record.currentRecordId ?? record.recordId, version: record.currentVersion ?? record.version }; }
function edgeIsCurrent(edge) { return edge.endpointVersions?.source?.status === 'current' && edge.endpointVersions?.target?.status === 'current'; }
function edgeCitation(edge) { return { namespace: edge.namespace, category: edge.category, relationshipType: edge.relationshipType, fromLogicalId: edge.fromLogicalId, fromRecordId: edge.fromRecordId, toLogicalId: edge.toLogicalId, toRecordId: edge.toRecordId, logicalRelationshipId: edge.logicalRelationshipId, relationshipId: edge.relationshipId, endpointVersions: edge.endpointVersions }; }
function recordCitation(record) { return { ref: ref(record), logicalType: record.logicalType, payloadDigest: canonicalArchitectureDigest(record.payload ?? {}) }; }
function compareRefs(left, right) { return architectureRefKey(left).localeCompare(architectureRefKey(right)); }
function compareCanonical(left, right) { return canonicalArchitectureDigest(left).localeCompare(canonicalArchitectureDigest(right)); }
function sameRefSets(left, right) { const a = [...new Set(left.map(architectureRefKey))].sort(); const b = [...new Set(right.map(architectureRefKey))].sort(); return a.length === b.length && a.every((value, index) => value === b[index]); }
function sameStringSets(left, right) { const a = [...new Set(left)].sort(); const b = [...new Set(right)].sort(); return a.length === b.length && a.every((value, index) => value === b[index]); }
function blocker(group, code, message, refValue) { return { group, order: BLOCKER_GROUP[group], code, message, ...(refValue ? { ref: refValue } : {}) }; }
function warning(group, code, message, refValue) { return { group, order: BLOCKER_GROUP[group], code, message, ...(refValue ? { ref: refValue } : {}) }; }
function orderReasons(reasons) { return reasons.sort((left, right) => left.order - right.order || left.code.localeCompare(right.code) || architectureRefKey(left.ref ?? emptyRef()).localeCompare(architectureRefKey(right.ref ?? emptyRef()))).map(({ group, order, ...reason }) => reason); }
function emptyRef() { return { namespace: '', logicalId: '', recordId: '', version: 0 }; }
function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function isExactRef(value) { return value && typeof value.namespace === 'string' && typeof value.logicalId === 'string' && typeof value.recordId === 'string' && Number.isInteger(value.version); }