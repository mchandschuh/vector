import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSnapshotCommands } from './src/SnapshotCommands.mjs';
import { dirtySnapshotProofValidator } from './src/DirtySnapshotProofValidator.mjs';
import { designSpecValidator } from './src/DesignSpecValidator.mjs';
import { createRunIngestionCommands } from './src/RunIngestionCommands.mjs';
import { sdlcApplicabilityProvider } from './src/SdlcApplicabilityProvider.mjs';
import { createRunAssertionPlanCommands } from './src/RunAssertionPlanCommands.mjs';
import { createReviewCommands } from './src/ReviewCommands.mjs';
import { createEvidenceCommands } from './src/EvidenceCommands.mjs';
import { createEvidenceStateReportCommands } from './src/EvidenceStateReport.mjs';
import { createScopedEvidenceAssertionCommands } from './src/ScopedEvidenceAssertionCommands.mjs';
import { createCoreCommands } from './src/CoreCommands.mjs';
import { createLifecycleViewCommands } from './src/LifecycleViewCommands.mjs';
import { createPlanningConvenienceCommands } from './src/PlanningConvenienceCommands.mjs';
import { createClarificationCommands } from './src/ClarificationCommands.mjs';
import { createHandoffCommands } from './src/HandoffCommands.mjs';
import { createClarificationGateCommands } from './src/ClarificationGateCommands.mjs';
import { clarificationAuditProvider } from './src/ClarificationAuditProvider.mjs';
import { evidenceAuditProvider } from './src/EvidenceAuditProvider.mjs';
import { phaseTwoAuditProvider } from './src/PhaseTwoAuditProvider.mjs';
import { createTemporalRevalidationCommands } from './src/TemporalRevalidationView.mjs';
import { createSharedLibraryImpactCommands } from './src/SharedLibraryImpactCommands.mjs';
import { createReleaseDeploymentIngestionCommands } from './src/ReleaseDeploymentIngestionCommands.mjs';
import { createRepositoryAliasCommands } from './src/RepositoryAliasCommands.mjs';
import { createProductBoundaryCommands } from './src/ProductBoundaryCommands.mjs';
import { createPlanningIssueAssumptionCommands } from './src/PlanningIssueAssumptionCommands.mjs';
import { repositoryAliasAuditProvider } from './src/RepositoryAliasAuditProvider.mjs';
import { proxyMergeAttributionAuditProvider } from './src/ProxyMergeAttributionAuditProvider.mjs';
import { sdlcPlannedCommitTargetProvider } from './src/SdlcPlannedCommitTargetProvider.mjs';
import { sdlcPlannedCommitReadinessProvider } from './src/SdlcPlannedCommitReadinessProvider.mjs';
import { sdlcPlannedCommitContextProvider } from './src/SdlcPlannedCommitContextProvider.mjs';
import { sdlcClarificationWorkflowContextProvider } from './src/ClarificationWorkflowContextProvider.mjs';
import { sdlcEligibleScopedWorkContextProvider } from './src/EligibleScopedWorkContextProvider.mjs';
import { sdlcReviewWorkflowContextProvider } from './src/ReviewWorkflowContextProvider.mjs';
import { sdlcEligibleScopedWorkTargetProvider } from './src/SdlcEligibleScopedWorkTargetProvider.mjs';
import { sdlcEligibleScopedWorkReadinessProvider } from './src/SdlcEligibleScopedWorkReadinessProvider.mjs';
import { sdlcClarificationWorkflowTargetProvider } from './src/ClarificationWorkflowTargetProvider.mjs';
import { sdlcClarificationWorkflowReadinessProvider } from './src/ClarificationWorkflowReadinessProvider.mjs';
import { sdlcRepositoryBoundPlanningWorkflowTargetProvider } from './src/RepositoryBoundPlanningWorkflowTargetProvider.mjs';
import { sdlcRepositoryBoundPlanningWorkflowReadinessProvider } from './src/RepositoryBoundPlanningWorkflowReadinessProvider.mjs';
import { sdlcRepositoryBoundPlanningWorkflowContextProvider } from './src/RepositoryBoundPlanningWorkflowContextProvider.mjs';
import { sdlcArchitectureProposalWorkflowContextProvider } from './src/ArchitectureProposalWorkflowContextProvider.mjs';
import { sdlcAgentToolDefinitions } from './src/AgentToolDefinitions.mjs';
import { sdlcWorkflowProfileDefinitions } from './src/WorkflowProfileDefinitions.mjs';
import { createExactTraceabilityCommands } from './src/ExactTraceabilityCommands.mjs';
import { createGraphAnswerCommands } from './src/GraphAnswerCommands.mjs';
import { createCoverageCommands } from './src/CoverageCommands.mjs';
import { createInitialTestStrategyMappingCommands } from './src/InitialTestStrategyMappingCommands.mjs';
import { createTestCaseProposalCommands } from './src/TestCaseProposalCommands.mjs';
import { createTraceabilityMaterializationCommands } from './src/TraceabilityMaterializationCommands.mjs';
import { createTestStrategyLinkedCommands } from './src/TestStrategyLinkedCommands.mjs';
import { createRepositoryScopedWorkItemCommands } from './src/RepositoryScopedWorkItemMaterialization.mjs';
import { createReviewStateCommands } from './src/ReviewStateCommands.mjs';
import { createHumanInboxCommands } from './src/HumanInboxCommands.mjs';
import { createHumanClarificationAnswerCommands } from './src/HumanClarificationAnswerCommands.mjs';
import { createFocusedRoleCommands } from './src/FocusedRoleCommands.mjs';
import { createRunHealthCommands } from './src/RunHealthCommands.mjs';
import { phase7DecisionAdoption } from './src/Phase7DecisionAdoption.mjs';
import { createBoundedIntakeCommands } from './src/BoundedIntakeCommands.mjs';
import { createInteractionProfileCommands } from './src/InteractionProfileCommands.mjs';
import { createAcceptanceCriterionAllocatorCommands } from './src/AcceptanceCriterionAllocatorCommands.mjs';
import { createAtomicCriterionRequirementMutationCommands } from './src/AtomicCriterionRequirementMutationCommands.mjs';
import { createCriterionCorrespondenceCommands } from './src/CriterionCorrespondenceCommands.mjs';
import { createRequirementProposalCommands } from './src/RequirementProposalCommands.mjs';
import { createRequirementFinalizationCommands } from './src/RequirementFinalizationCommands.mjs';
import { createPlanningIssueRepresentationCommands } from './src/PlanningIssueRepresentationCommands.mjs';
import { createPlanningIssueLifecycleCommands } from './src/PlanningIssueLifecycleCommands.mjs';
import { createRiskClassificationCommands } from './src/RiskClassificationCommands.mjs';
import { createRiskPolicyEvaluationCommands } from './src/RiskPolicyEvaluationCommands.mjs';
import { createRequirementsReadyCommands } from './src/RequirementsReadyCommands.mjs';
import { createArchitectureReadyCommands } from './src/ArchitectureReadyCommands.mjs';
import { createGraphAnswerCompositionCommands } from './src/GraphAnswerCompositionCommands.mjs';
import { createGraphContextSufficiencyCommands } from './src/GraphContextSufficiencyCommands.mjs';
import { createAmbiguityDispositionCommands } from './src/AmbiguityDispositionCommands.mjs';
import { createSemanticQuestionEquivalenceCommands } from './src/SemanticQuestionEquivalenceCommands.mjs';
import { createQuestionPlanningCommands } from './src/QuestionPlanningCommands.mjs';
import { createStructuredAnswerApplicationMappingCommands } from './src/StructuredAnswerApplicationMappingCommands.mjs';
import { createFreeTextAnswerProposalCommands } from './src/FreeTextAnswerProposalCommands.mjs';
import { sdlcReviewWorkflowTargetProvider } from './src/ReviewWorkflowTargetProvider.mjs';
import { sdlcReviewWorkflowReadinessProvider } from './src/ReviewWorkflowReadinessProvider.mjs';
import { requirementAuthorAgentWork } from './src/agent-work/requirementAuthor.agentWork.mjs';
import { architectureProposerAgentWork, architectureProposerTargetProvider, architectureProposerReadinessProvider } from './src/agent-work/architectureProposer.agentWork.mjs';
import { testPlannerAgentWork } from './src/agent-work/testPlanner.agentWork.mjs';
import { createArchitectureDriverScenarioCommands } from './src/ArchitectureDriverScenarioCommands.mjs';
import { createArchitectureDecisionProposalCommands } from './src/ArchitectureDecisionProposalCommands.mjs';
import { createArchitectureDecisionFinalizationCommands } from './src/ArchitectureDecisionFinalizationCommands.mjs';
import { createSystemContextProposalCommands } from './src/SystemContextProposalCommands.mjs';
import { createDesignObligationProposalCommands } from './src/DesignObligationProposalCommands.mjs';
import { createComponentAllocationCommands } from './src/ComponentAllocationCommands.mjs';
import { createDetailedDesignCommands } from './src/DetailedDesignCommands.mjs';
import { createProductDesignStrategyReadyCommands } from './src/ProductDesignStrategyReadyCommands.mjs';
import { createAggregateCommands } from './src/AggregateCommands.mjs';
import { createRepositoryBootstrapCommands, createFeatureCreateCommands, createFeatureCreateBatchCommands } from './src/AggregateMutationCommands.mjs';
import { createPlanningReviewCommands } from './src/PlanningReviewCommands.mjs';
import { createFeatureFinalizeCommands } from './src/FeatureFinalizeCommands.mjs';
import { createFeatureContextCommands } from './src/FeatureContextCommands.mjs';
import { createFeatureReadinessCommands } from './src/FeatureReadinessCommands.mjs';
import { createPlanReferenceCommands } from './src/PlanReferenceCommands.mjs';

const moduleRoot = dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(readFileSync(join(moduleRoot, 'module-catalog.json'), 'utf8'));
const enabled = catalog.definitions.filter((entry) => /^phase-[1-9][0-9]*-enabled$/.test(entry.installStatus));
const artifact = (entry) => JSON.parse(readFileSync(join(moduleRoot, entry.artifact), 'utf8'));
const schema = (entry) => {
  const definition = artifact(entry);
  return { logicalId: definition.logicalId, targetLogicalType: definition.payload.targetLogicalType, title: definition.title, summary: definition.summary, content: definition.content, jsonSchema: definition.payload.jsonSchema, artifactPath: entry.artifact, moduleId: 'sdlc', moduleVersion: '1.0.0', metadata: definition.metadata ?? {} };
};
const relationship = (entry) => {
  const definition = artifact(entry);
  return {
    definition: {
      logicalId: definition.logicalId,
      ...definition.payload,
      ownerModuleId: 'sdlc',
      ownerModuleVersion: '1.0.0',
    },
    artifactPath: entry.artifact,
  };
};

/** Checked-in reference manifest: all domain vocabulary is derived from its catalog. */
export const vdbDomainModule = {
  apiVersion: 1,
  id: 'sdlc',
  version: '1.0.0',
  describe: 'Phase 1 software-delivery lifecycle domain vocabulary and policies.',
  commands: createCoreCommands(() => vdbDomainModule.relationshipDefinitions),
  createCommands: (runtime) => [...createAggregateCommands(), ...createRepositoryBootstrapCommands(), ...createFeatureCreateCommands(), ...createFeatureCreateBatchCommands(), ...createPlanningReviewCommands(), ...createFeatureFinalizeCommands(), ...createFeatureContextCommands(), ...createFeatureReadinessCommands(), ...createPlanReferenceCommands(), ...createBoundedIntakeCommands(), ...createInteractionProfileCommands(), ...createAcceptanceCriterionAllocatorCommands(), ...createAtomicCriterionRequirementMutationCommands(), ...createCriterionCorrespondenceCommands(), ...createRequirementProposalCommands(), ...createRequirementFinalizationCommands(), ...createTestCaseProposalCommands(), ...createPlanningIssueRepresentationCommands(), ...createPlanningIssueLifecycleCommands(), ...createRiskClassificationCommands(), ...createRiskPolicyEvaluationCommands(), ...createRequirementsReadyCommands(), ...createArchitectureReadyCommands(), ...createProductDesignStrategyReadyCommands(), ...createTestStrategyLinkedCommands(), ...createRepositoryScopedWorkItemCommands(), ...createGraphAnswerCommands(), ...createGraphContextSufficiencyCommands(), ...createAmbiguityDispositionCommands(), ...createSemanticQuestionEquivalenceCommands(), ...createQuestionPlanningCommands(), ...createStructuredAnswerApplicationMappingCommands(), ...createFreeTextAnswerProposalCommands(), ...createProductBoundaryCommands(), ...createPlanningIssueAssumptionCommands(), ...createArchitectureDriverScenarioCommands(), ...createArchitectureDecisionProposalCommands(), ...createArchitectureDecisionFinalizationCommands(), ...createSystemContextProposalCommands(), ...createDesignObligationProposalCommands(), ...createComponentAllocationCommands(), ...createDetailedDesignCommands(), ...createSnapshotCommands(runtime), ...createRunIngestionCommands(runtime), ...createRunAssertionPlanCommands(runtime), ...createReviewCommands(runtime), ...createEvidenceCommands(runtime), ...createEvidenceStateReportCommands(runtime), ...createScopedEvidenceAssertionCommands(runtime), ...createCoreCommands(() => vdbDomainModule.relationshipDefinitions)],
  schemas: enabled.filter((entry) => entry.kind === 'record').map(schema),
  relationshipDefinitions: enabled.filter((entry) => entry.kind === 'relationship').map(relationship),
  validators: [dirtySnapshotProofValidator, designSpecValidator],
  applicabilityProviders: [sdlcApplicabilityProvider],
  workflowTargetProviders: [sdlcPlannedCommitTargetProvider, sdlcEligibleScopedWorkTargetProvider, sdlcClarificationWorkflowTargetProvider, sdlcReviewWorkflowTargetProvider, sdlcRepositoryBoundPlanningWorkflowTargetProvider, architectureProposerTargetProvider],
  workflowReadinessProviders: [sdlcPlannedCommitReadinessProvider, sdlcEligibleScopedWorkReadinessProvider, sdlcClarificationWorkflowReadinessProvider, sdlcReviewWorkflowReadinessProvider, sdlcRepositoryBoundPlanningWorkflowReadinessProvider, architectureProposerReadinessProvider],
  agentToolDefinitions: sdlcAgentToolDefinitions,
  workflowProfileDefinitions: sdlcWorkflowProfileDefinitions,
  workflowContextProviders: [sdlcPlannedCommitContextProvider, sdlcClarificationWorkflowContextProvider, sdlcEligibleScopedWorkContextProvider, sdlcReviewWorkflowContextProvider, sdlcRepositoryBoundPlanningWorkflowContextProvider, sdlcArchitectureProposalWorkflowContextProvider],
  agentWorkDefinitions: [requirementAuthorAgentWork, architectureProposerAgentWork, testPlannerAgentWork],
  auditProviders: [{ id: 'sdlc.phase7-decision-adoption', audit: async () => phase7DecisionAdoption.validate().issues.map((code) => ({ ruleId: 'sdlc.phase7.decision-adoption', owner: 'module:sdlc', severity: 'error', code, message: code, affectedRefs: [] })) }, {
    id: 'sdlc.relationship-lint',
    audit: async ({ namespace, relationshipLint }) => {
      const report = await relationshipLint.lint(namespace);
      return report.findings.map((finding) => ({ ruleId: finding.code === 'UNREGISTERED_PREDICATE' ? 'core.predicate.unregistered' : finding.code === 'GENERIC_RELATIONSHIP_LINT' ? 'core.relationship.generic-lint' : finding.code === 'REQUIRED_RELATIONSHIP_MISSING' ? 'core.relationship.required' : finding.code === 'LEGACY_ENDPOINT_UNRESOLVED' ? 'core.endpoint.legacy-uncertain' : 'core.definition.provenance', owner: 'module:sdlc', severity: finding.severity, code: finding.code, message: finding.message, affectedRefs: finding.relationshipId ? [finding.relationshipId] : finding.recordLogicalId ? [finding.recordLogicalId] : [], details: finding.details }));
    },
  }, clarificationAuditProvider, evidenceAuditProvider, phaseTwoAuditProvider, repositoryAliasAuditProvider, proxyMergeAttributionAuditProvider],
};