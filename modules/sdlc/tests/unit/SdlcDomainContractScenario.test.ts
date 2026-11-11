import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { evaluateSdlcCrossNamespacePolicy, SdlcDomainContractEvaluator, type SdlcScenario, type SdlcScenarioRecord } from '../../src/SdlcDomainContractEvaluator.js';

const modulesRoot = join(process.cwd(), 'modules');
const timestamp = '2026-07-30T12:00:00Z';
const record = (id: string, logicalType: string, payload: Record<string, unknown>, namespace = 'sdlc_main'): SdlcScenarioRecord => ({ id, logicalType, namespace, document: { title: id, payload, metadata: { timestamp } } });
const baseRecords = (): SdlcScenarioRecord[] => [
  record('sdlc_change_request', 'change-request', { kind: 'feature', status: 'accepted' }),
  record('sdlc_requirement', 'requirement', { kind: 'functional', status: 'active', acceptanceCriteria: [{ id: 'AC-1', statement: 'The system must trace the work.' }] }),
  record('sdlc_decision', 'decision', { kind: 'architecture', status: 'accepted', alternatives: [{ id: 'ALT-1', summary: 'Use typed relationships.', outcome: 'selected' }] }),
  record('sdlc_work_item', 'work-item', { kind: 'task', status: 'open' }),
  record('sdlc_code_artifact', 'code-artifact', { kind: 'file', repository: { namespace: 'sdlc_main', logicalId: 'sdlc_repository' }, locator: { kind: 'file', uri: 'file:///repo/src/trace.ts' } }),
  record('sdlc_test_case', 'test-case', { kind: 'unit', status: 'active', steps: [{ id: 'STEP-1', action: 'Run trace test.', expected: 'Trace is available.' }] }),
];

describe('SDLC pre-runtime domain contract scenarios', () => {
  it('sdlc_accepts_change_request_requirement_decision_work_artifact_test topology', async () => {
    const evaluator = await SdlcDomainContractEvaluator.fromModuleRoot(modulesRoot);
    const scenario: SdlcScenario = { id: 'sdlc_accepts_change_request_requirement_decision_work_artifact_test', records: baseRecords(), edges: [
      { sourceId: 'sdlc_change_request', predicate: 'addresses', targetId: 'sdlc_requirement' },
      { sourceId: 'sdlc_requirement', predicate: 'constrains', targetId: 'sdlc_decision' },
      { sourceId: 'sdlc_decision', predicate: 'constrains', targetId: 'sdlc_work_item' },
      { sourceId: 'sdlc_decision', predicate: 'constrains', targetId: 'sdlc_code_artifact' },
      { sourceId: 'sdlc_test_case', predicate: 'validates', targetId: 'sdlc_decision' },
    ] };
    expect(evaluator.evaluate(scenario)).toEqual([]);
  });

  it('sdlc_accepts_recursive_work_decomposition_and_rejects_a_cycle', async () => {
    const evaluator = await SdlcDomainContractEvaluator.fromModuleRoot(modulesRoot);
    const records = [record('sdlc_work_parent', 'work-item', { kind: 'task', status: 'open' }), record('sdlc_work_child', 'work-item', { kind: 'task', status: 'open' }), record('sdlc_work_grandchild', 'work-item', { kind: 'task', status: 'open' })];
    expect(evaluator.evaluate({ id: 'sdlc_recursive_work_decomposition', records, edges: [{ sourceId: 'sdlc_work_parent', predicate: 'decomposes', targetId: 'sdlc_work_child' }, { sourceId: 'sdlc_work_child', predicate: 'decomposes', targetId: 'sdlc_work_grandchild' }] })).toEqual([]);
    expect(evaluator.evaluate({ id: 'sdlc_reject_decomposition_cycle', records, edges: [{ sourceId: 'sdlc_work_parent', predicate: 'decomposes', targetId: 'sdlc_work_child' }, { sourceId: 'sdlc_work_child', predicate: 'decomposes', targetId: 'sdlc_work_parent' }] })).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'sdlc_cycle_detected' })]));
  });

  it('sdlc_rejects_bad_endpoint_and_invalid_enabled_document', async () => {
    const evaluator = await SdlcDomainContractEvaluator.fromModuleRoot(modulesRoot);
    const records = baseRecords();
    records[1] = record('sdlc_requirement', 'requirement', { kind: 'functional', status: 'active', acceptanceCriteria: [] });
    const violations = evaluator.evaluate({ id: 'sdlc_rejects_bad_endpoint_and_invalid_enabled_document', records, edges: [{ sourceId: 'sdlc_change_request', predicate: 'validates', targetId: 'sdlc_requirement' }] });
    expect(violations).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'sdlc_invalid_document' }), expect.objectContaining({ code: 'sdlc_invalid_endpoint' })]));
  });

  it('sdlc_validates_allow_deny_and_inherit_cross_namespace options', () => {
    expect(evaluateSdlcCrossNamespacePolicy('allow')).toBe(true);
    expect(evaluateSdlcCrossNamespacePolicy('deny')).toBe(false);
    expect(evaluateSdlcCrossNamespacePolicy('inherit', 'allow')).toBe(true);
    expect(evaluateSdlcCrossNamespacePolicy('inherit', 'deny')).toBe(false);
    expect(evaluateSdlcCrossNamespacePolicy('inherit')).toBe(false);
  });

  it('sdlc_enforces_inherited_cross_namespace decisions and allows generic fallback', async () => {
    const evaluator = await SdlcDomainContractEvaluator.fromModuleRoot(modulesRoot);
    const records = baseRecords(); records[1] = { ...records[1], namespace: 'sdlc_other' };
    const denied = evaluator.evaluate({ id: 'sdlc_cross_namespace_inherit_denied', records, edges: [{ sourceId: 'sdlc_change_request', predicate: 'addresses', targetId: 'sdlc_requirement', inheritedCrossNamespace: 'deny' }] });
    expect(denied).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'sdlc_cross_namespace_denied' })]));
    expect(evaluator.evaluate({ id: 'sdlc_generic_fallback', records: [record('sdlc_generic_left', 'note', {}, 'sdlc_main'), record('sdlc_generic_right', 'incident', {}, 'sdlc_other')], edges: [{ sourceId: 'sdlc_generic_left', targetId: 'sdlc_generic_right' }] })).toEqual([]);
  });

  it('sdlc_accepts_phase_two_execution vocabulary while still rejecting an invalid enabled document', async () => {
    const evaluator = await SdlcDomainContractEvaluator.fromModuleRoot(modulesRoot);
    const executionRun = record('sdlc_execution_run', 'execution-run', { kind: 'test', sourceAuthority: { system: 'ci', externalId: 'run-1', canonicalUrl: 'https://ci.example.test/runs/1' }, idempotencyKey: 'run-1', invokedAt: timestamp, runner: { kind: 'service', id: 'ci' }, command: 'npm test', completeness: 'complete' });
    const testCase = record('sdlc_test_case', 'test-case', { kind: 'unit', status: 'active', steps: [{ id: 'STEP-1', action: 'Run.', expected: 'Pass.' }] });
    expect(evaluator.evaluate({ id: 'sdlc_phase_two_execution_enabled', records: [executionRun, testCase], edges: [{ sourceId: 'sdlc_execution_run', predicate: 'executes', targetId: 'sdlc_test_case' }] })).toEqual([]);
    const invalid = evaluator.evaluate({ id: 'sdlc_phase_two_execution_invalid_document', records: [record('sdlc_execution_run', 'execution-run', {}), testCase], edges: [{ sourceId: 'sdlc_execution_run', predicate: 'executes', targetId: 'sdlc_test_case' }] });
    expect(invalid).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'sdlc_invalid_document', recordId: 'sdlc_execution_run' })]));
  });
});