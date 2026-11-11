import { describe, expect, it } from 'vitest';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';
import { evaluateRequirementsReady, requirementsReadyInputSchema } from '../../src/RequirementsReadyContract.mjs';

const ref = (logicalId: string, recordId: string, version = 1) => ({ namespace: 'team', logicalId, recordId, version });
const identity = (id: string, fill: string) => ({ id, version: '1.0.0', digest: `sha256:${fill.repeat(64)}` });
const base = (overrides: Record<string, unknown> = {}) => ({ product: { ref: ref('feature.portal', 'feature-v1'), current: true, status: 'active' }, requirements: [{ ref: ref('requirement.portal', 'requirement-v1'), current: true, status: 'finalized', criteria: [{ id: 'AC-1-portal-loads', statement: 'The portal loads for a customer.' }] }], planningIssues: [], riskEvaluation: { status: 'evaluated', disposition: 'continue', classification: 'low-risk', policy: identity('phase09-risk-policy', 'a'), dependencyDigest: `sha256:${'b'.repeat(64)}`, authoritative: false, persistent: false }, governingPolicy: identity('phase09-requirements-ready', 'c'), evaluator: identity('sdlc.requirements-ready', 'd'), ...overrides });

describe('P9-22 product-level requirements-ready contract', () => {
  it('compiles a closed schema and executes negative examples', () => {
    const validator = new SchemaValidator(); validator.assertCompilable(requirementsReadyInputSchema);
    expect(validator.validate(requirementsReadyInputSchema, base()).valid).toBe(true);
    expect(validator.validate(requirementsReadyInputSchema, { ...base(), repository: ref('repo', 'repo-v1') }).valid).toBe(false);
    expect(validator.validate(requirementsReadyInputSchema, { ...base(), requirements: [{ ...base().requirements[0], criteria: [] }] }).valid).toBe(false);
    expect(validator.validate(requirementsReadyInputSchema, { ...base(), riskEvaluation: { ...base().riskEvaluation, disposition: 'require-human-review' } }).valid).toBe(true);
  });
  it('returns an exact ready receipt with citations and no execution authority', () => {
    const result = evaluateRequirementsReady(base());
    expect(result).toMatchObject({ status: 'ready', gate: 'requirements-ready', blockers: [], warnings: [], authoritative: false, persistent: false, repoLess: true, repositoryBinding: false, workflowEligible: false, architectureReady: false, testStrategyReady: false, executionAuthorized: false });
    expect(result.citations.requirements).toEqual([ref('requirement.portal', 'requirement-v1')]); expect(result.inputDigest).toMatch(/^sha256:[0-9a-f]{64}$/); expect(Object.isFrozen(result)).toBe(true);
  });
  it('fails closed for stale, unfinished, missing criteria, and risk blockers', () => {
    expect(evaluateRequirementsReady(base({ product: { ...base().product, current: false } }))).toMatchObject({ status: 'not-ready', blockers: [{ code: 'PRODUCT_STALE_OR_INACTIVE' }] });
    expect(evaluateRequirementsReady(base({ requirements: [{ ...base().requirements[0], status: 'draft' }] }))).toMatchObject({ status: 'not-ready', blockers: [{ code: 'REQUIREMENT_NOT_FINALIZED' }] });
    expect(evaluateRequirementsReady(base({ requirements: [{ ...base().requirements[0], criteria: [] }] }))).toMatchObject({ status: 'not-ready', blockers: [{ code: 'ACCEPTANCE_CRITERIA_MISSING' }] });
    expect(evaluateRequirementsReady(base({ riskEvaluation: { ...base().riskEvaluation, disposition: 'require-human-review' } }))).toMatchObject({ status: 'not-ready', blockers: [{ code: 'RISK_NOT_READY' }] });
  });
  it('blocks unresolved material issues but warns on non-blocking assumptions', () => {
    const issue = { ref: ref('issue.portal', 'issue-v1'), current: true, kind: 'assumption', state: 'active', materiality: 'advisory', affectedGates: ['requirements-ready'] };
    expect(evaluateRequirementsReady(base({ planningIssues: [issue] }))).toMatchObject({ status: 'ready', blockers: [], warnings: [{ code: 'PLANNING_ISSUE_ASSUMPTION_ACTIVE' }] });
    expect(evaluateRequirementsReady(base({ planningIssues: [{ ...issue, materiality: 'blocking' }] }))).toMatchObject({ status: 'not-ready', blockers: [{ code: 'PLANNING_ISSUE_ASSUMPTION_ACTIVE' }] });
  });
  it('changes the receipt digest only when exact cited input changes and rejects authority fields', () => {
    const first = evaluateRequirementsReady(base()); const changed = evaluateRequirementsReady(base({ evaluator: identity('sdlc.requirements-ready', 'e'.repeat(1)) }));
    expect(changed.inputDigest).not.toBe(first.inputDigest);
    expect(() => evaluateRequirementsReady({ ...base(), approved: true })).toThrowError(expect.objectContaining({ reasonCode: 'UNKNOWN_FIELD' }));
  });
});