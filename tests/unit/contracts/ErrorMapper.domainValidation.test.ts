import { describe, expect, it } from 'vitest';
import { DefaultErrorMapper, VdbErrorCode } from '../../../src/core/contracts/ErrorMapper.js';
import { JsonOutputFormatter } from '../../../src/core/contracts/OutputFormatter.js';
import { RelationshipContractValidationError } from '../../../src/core/relationships/index.js';
import { RelationshipDefinitionValidationError } from '../../../src/core/relationships/index.js';
import { AssertionContractError, AssertionNotFoundError } from '../../../src/core/assertions/index.js';
import { MutationPlanConflictError, MutationPlanValidationError } from '../../../src/core/mutations/index.js';
import { RetentionDependencyError } from '../../../src/core/storage/RecordService.js';
import { ModuleUnavailableError } from '../../../src/core/modules/moduleErrors.js';
import { CrossNamespaceAssertionRejectedError } from '../../../src/core/assertions/CrossNamespaceAssertionCoordinator.js';
import { CrossNamespaceEndpointError } from '../../../src/core/relationships/crossNamespacePolicy.js';
import { WorkflowCapabilityUnavailableError, WorkflowTargetContractError, WorkflowTargetRegistrationConflictError } from '../../../src/core/workflow/errors.js';
describe('DefaultErrorMapper domain validation', () => {
  it('preserves typed domain-validation code and violation details in command envelopes', () => {
    const error = new RelationshipContractValidationError([{ severity: 'error', code: 'RELATIONSHIP_DUPLICATE', message: 'Duplicate.' }]);
    expect(new DefaultErrorMapper().map(error)).toMatchObject({ code: VdbErrorCode.RELATIONSHIP_CONTRACT_INVALID, details: { violations: [{ code: 'RELATIONSHIP_DUPLICATE' }] } });
  });

  it.each(['40P01', '40001'])('maps PostgreSQL retryable SQLSTATE %s without leaking its message', (code) => {
    const error = Object.assign(new Error('deadlock detected'), { code });
    expect(new DefaultErrorMapper().map(error)).toMatchObject({
      code: VdbErrorCode.CONCURRENT_MODIFICATION,
      message: 'The record was modified concurrently; retry the operation.',
    });
  });
  it('sanitizes raw unique and unexpected PostgreSQL failures in public JSON output', () => {
    const mapper = new DefaultErrorMapper(); const formatter = new JsonOutputFormatter();
    const unique = Object.assign(new Error('duplicate key violates uq_current_managed_schema_target_per_namespace'), { code: '23505', constraint: 'uq_current_managed_schema_target_per_namespace' });
    const unexpected = Object.assign(new Error('server detail: secret database failure'), { code: 'XX000' });
    const uniqueEnvelope = formatter.formatError(mapper.map(unique));
    const unexpectedEnvelope = formatter.formatError(mapper.map(unexpected));
    expect(JSON.parse(uniqueEnvelope)).toEqual({ error: VdbErrorCode.ALREADY_EXISTS, message: 'The resource already exists' });
    expect(JSON.parse(unexpectedEnvelope)).toEqual({ error: VdbErrorCode.INTERNAL_ERROR, message: 'An internal error occurred. Retry the operation or contact an administrator.' });
    expect(`${uniqueEnvelope}\n${unexpectedEnvelope}`).not.toMatch(/uq_current|23505|XX000|secret database failure/i);
  });
  it('sanitizes unclassified raw errors rather than returning UNKNOWN with their message', () => {
    const envelope = new JsonOutputFormatter().formatError(new DefaultErrorMapper().map(new Error('untrusted backend detail')));
    expect(JSON.parse(envelope)).toEqual({ error: VdbErrorCode.INTERNAL_ERROR, message: 'An internal error occurred. Retry the operation or contact an administrator.' });
  });
  it('does not classify duplicate or connection-like raw messages without a typed error or SQLSTATE', () => {
    const mapper = new DefaultErrorMapper(); const formatter = new JsonOutputFormatter();
    for (const raw of [new Error('duplicate key from an untrusted backend'), new Error('connection refused by an untrusted backend')]) {
      const envelope = formatter.formatError(mapper.map(raw));
      expect(JSON.parse(envelope)).toEqual({ error: VdbErrorCode.INTERNAL_ERROR, message: 'An internal error occurred. Retry the operation or contact an administrator.' });
      expect(envelope).not.toContain(raw.message);
    }
  });
  it('maps typed definition validation without relying on a message pattern', () => {
    const error = new RelationshipDefinitionValidationError([{ code: 'INVALID_DEFINITION_PREDICATE', message: 'unrelated text', field: 'predicate' }]);
    expect(new DefaultErrorMapper().map(error)).toMatchObject({ code: VdbErrorCode.DEFINITION_INVALID, details: { issues: [{ code: 'INVALID_DEFINITION_PREDICATE' }] } });
  });
  it('maps temporal policy-owner compatibility failures with safe repair diagnostics', () => {
    const error = new ModuleUnavailableError({ moduleId: 'demo', namespace: 'work', operation: 'write', installationStatus: 'disabled', definitionLogicalId: 'policy_demo', definitionRecordId: 'definition_v1', expectedModuleVersion: '1.0.0', actualModuleVersion: '1.0.0', reason: 'module-not-active', repairHint: 'Restore the policy owner.' });
    expect(new DefaultErrorMapper().map(error)).toMatchObject({ code: VdbErrorCode.MODULE_UNAVAILABLE, details: { moduleId: 'demo', namespace: 'work', definitionLogicalId: 'policy_demo', definitionRecordId: 'definition_v1', expectedModuleVersion: '1.0.0', actualModuleVersion: '1.0.0', reason: 'module-not-active' } });
  });
  it.each([
    [new AssertionContractError(['exact version required']), VdbErrorCode.ASSERTION_CONTRACT_INVALID, { issues: ['exact version required'] }],
    [new AssertionNotFoundError('assert_missing'), VdbErrorCode.ASSERTION_NOT_FOUND, { assertionId: 'assert_missing' }],
    [new MutationPlanValidationError(['duplicate alias']), VdbErrorCode.MUTATION_PLAN_INVALID, { issues: ['duplicate alias'] }],
    [new MutationPlanConflictError(), VdbErrorCode.MUTATION_PLAN_CONFLICT, undefined],
    [new WorkflowCapabilityUnavailableError('WORKFLOW_TARGET_PROVIDER_UNAVAILABLE'), VdbErrorCode.WORKFLOW_CAPABILITY_UNAVAILABLE, { reasonCode: 'WORKFLOW_TARGET_PROVIDER_UNAVAILABLE' }],
    [new WorkflowTargetContractError('WORKFLOW_EXACT_REF_INVALID', 'unrelated message'), VdbErrorCode.WORKFLOW_CONTRACT_INVALID, { reasonCode: 'WORKFLOW_EXACT_REF_INVALID' }],
    [new WorkflowTargetRegistrationConflictError(), VdbErrorCode.WORKFLOW_TARGET_REGISTRATION_CONFLICT, undefined],
    [new RetentionDependencyError({ namespace: 'work', logicalId: 'result', recordId: 'result_v1', dependencies: { assertion_evidence: 1 } }), VdbErrorCode.RETENTION_DEPENDENCY_BLOCKED, { namespace: 'work', logicalId: 'result', recordId: 'result_v1', dependencies: { assertion_evidence: 1 } }],
    [new CrossNamespaceEndpointError({ candidate: 'bare-id' }), VdbErrorCode.CROSS_NAMESPACE_ENDPOINT_INVALID, { candidate: 'bare-id' }],
    [new CrossNamespaceAssertionRejectedError({ reasonCode: 'CROSS_NAMESPACE_POLICY_DENIED', predicate: 'dependsOn', source: { namespace: 'a', logicalId: 'x' }, target: { namespace: 'b', logicalId: 'y' } }), VdbErrorCode.CROSS_NAMESPACE_ASSERTION_REJECTED, { reasonCode: 'CROSS_NAMESPACE_POLICY_DENIED', predicate: 'dependsOn', source: { namespace: 'a', logicalId: 'x' }, target: { namespace: 'b', logicalId: 'y' } }],
  ])('maps generic assertion/plan error %s to a stable public code', (error, code, details) => {
    const mapped = new DefaultErrorMapper().map(error);
    expect(mapped.code).toBe(code);
    if (details !== undefined) expect(mapped.details).toEqual(details);
  });
});
