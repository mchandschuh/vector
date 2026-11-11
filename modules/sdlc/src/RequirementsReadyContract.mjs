import { createHash } from 'node:crypto';

const ISSUE_KINDS = ['assumption', 'ambiguity', 'contradiction'];
const ISSUE_STATES = ['active', 'review-required', 'resolved', 'rejected', 'expired', 'superseded'];
const MATERIALITIES = ['blocking', 'advisory'];
const RISK_DISPOSITIONS = ['continue', 'require-human-review', 'remain-unclassified', 'reject-unauthorized-transition'];
const DIGEST_PATTERN = '^sha256:[0-9a-f]{64}$';
const DIGEST = /^sha256:[0-9a-f]{64}$/u;

export const requirementsReadyInputSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'SDLC product-level requirements-ready evaluation input',
  description: 'Closed exact-input contract for product-level requirements readiness; it reports a readiness fact without approval, repository binding, Workflow eligibility, or execution authority.',
  type: 'object', additionalProperties: false,
  required: ['product', 'requirements', 'planningIssues', 'riskEvaluation', 'governingPolicy', 'evaluator'],
  properties: {
    product: { $ref: '#/$defs/product', description: 'Exact current product boundary under evaluation.' },
    requirements: { type: 'array', minItems: 1, items: { $ref: '#/$defs/requirement' }, description: 'Exact finalized requirements and acceptance criteria for the product boundary.' },
    planningIssues: { type: 'array', items: { $ref: '#/$defs/planningIssue' }, description: 'Relevant exact planning issues; advisory assumptions become warnings while blocking unresolved issues fail closed.' },
    riskEvaluation: { $ref: '#/$defs/riskEvaluation', description: 'Exact P9-21 risk-policy result governing readiness.' },
    governingPolicy: { $ref: '#/$defs/versionedIdentity', description: 'Governing requirements-readiness policy identity and digest.' },
    evaluator: { $ref: '#/$defs/versionedIdentity', description: 'Exact requirements-ready evaluator identity and version.' },
  },
  $defs: {
    exactRef: { type: 'object', additionalProperties: false, required: ['namespace', 'logicalId', 'recordId', 'version'], description: 'Exact immutable Vector record-version reference.', properties: { namespace: { type: 'string', minLength: 1, description: 'Namespace containing the referenced version.' }, logicalId: { type: 'string', minLength: 1, description: 'Stable logical identity of the referenced record.' }, recordId: { type: 'string', minLength: 1, description: 'Immutable physical identity of the referenced version.' }, version: { type: 'integer', minimum: 1, description: 'Positive immutable version number.' } } },
    versionedIdentity: { type: 'object', additionalProperties: false, required: ['id', 'version', 'digest'], description: 'Exact versioned policy or evaluator identity.', properties: { id: { type: 'string', minLength: 1, description: 'Stable identity of the policy or evaluator.' }, version: { type: 'string', minLength: 1, description: 'Exact adopted version.' }, digest: { type: 'string', pattern: DIGEST_PATTERN, description: 'Canonical SHA-256 digest of the exact policy or evaluator contract.', examples: [`sha256:${'a'.repeat(64)}`] } } },
    product: { type: 'object', additionalProperties: false, required: ['ref', 'current', 'status'], description: 'Product boundary facts required for a product-level readiness evaluation.', properties: { ref: { $ref: '#/$defs/exactRef', description: 'Exact product boundary version.' }, current: { type: 'boolean', description: 'Whether the supplied product ref is the current product version.' }, status: { type: 'string', enum: ['active'], description: 'Product boundary must remain active for readiness.' } } },
    criterion: { type: 'object', additionalProperties: false, required: ['id', 'statement'], description: 'Observable acceptance condition belonging to a finalized requirement.', properties: { id: { type: 'string', minLength: 1, description: 'Stable criterion identity.' }, statement: { type: 'string', minLength: 1, description: 'Observable criterion statement.' } } },
    requirement: { type: 'object', additionalProperties: false, required: ['ref', 'current', 'status', 'criteria'], description: 'Exact finalized requirement and its acceptance criteria.', properties: { ref: { $ref: '#/$defs/exactRef', description: 'Exact requirement version.' }, current: { type: 'boolean', description: 'Whether the supplied requirement ref is current.' }, status: { type: 'string', enum: ['finalized'], description: 'Only finalized requirements may make a product ready.' }, criteria: { type: 'array', minItems: 1, items: { $ref: '#/$defs/criterion' }, description: 'Non-empty observable acceptance criteria.' } } },
    planningIssue: { type: 'object', additionalProperties: false, required: ['ref', 'current', 'kind', 'state', 'materiality', 'affectedGates'], description: 'Relevant exact planning-issue state affecting readiness.', properties: { ref: { $ref: '#/$defs/exactRef', description: 'Exact planning-issue version.' }, current: { type: 'boolean', description: 'Whether the supplied issue ref is current.' }, kind: { type: 'string', enum: ISSUE_KINDS, description: 'Governed planning-issue kind.' }, state: { type: 'string', enum: ISSUE_STATES, description: 'Current lifecycle state of the issue.' }, materiality: { type: 'string', enum: MATERIALITIES, description: 'Blocking materiality prevents readiness; advisory materiality becomes a warning.' }, affectedGates: { type: 'array', items: { type: 'string', minLength: 1, description: 'Named product gate affected by this issue.' }, description: 'Product gates to which the issue applies.' } } },
    riskEvaluation: { type: 'object', additionalProperties: false, required: ['status', 'disposition', 'classification', 'policy', 'dependencyDigest', 'authoritative', 'persistent'], description: 'Exact non-authoritative P9-21 result required by product readiness.', properties: { status: { type: 'string', enum: ['evaluated'], description: 'Completed P9-21 evaluation status.' }, disposition: { type: 'string', enum: RISK_DISPOSITIONS, description: 'Bounded P9-21 disposition; only continue permits readiness.' }, classification: { type: 'string', minLength: 1, description: 'Risk classification carried into readiness.' }, policy: { $ref: '#/$defs/versionedIdentity', description: 'Exact policy identity used by P9-21.' }, dependencyDigest: { type: 'string', pattern: DIGEST_PATTERN, description: 'Exact P9-21 dependency digest.', examples: [`sha256:${'b'.repeat(64)}`] }, authoritative: { const: false, description: 'Risk evaluation cannot approve product readiness.' }, persistent: { const: false, description: 'Risk evaluation is repo-less and non-persistent.' } } },
  },
  examples: [{ product: { ref: { namespace: 'team', logicalId: 'feature.portal', recordId: 'feature-v1', version: 1 }, current: true, status: 'active' }, requirements: [{ ref: { namespace: 'team', logicalId: 'requirement.portal', recordId: 'requirement-v1', version: 1 }, current: true, status: 'finalized', criteria: [{ id: 'AC-1-portal-loads', statement: 'The portal loads for a customer.' }] }], planningIssues: [], riskEvaluation: { status: 'evaluated', disposition: 'continue', classification: 'low-risk', policy: { id: 'phase09-risk-policy', version: '1.0.0', digest: `sha256:${'c'.repeat(64)}` }, dependencyDigest: `sha256:${'d'.repeat(64)}`, authoritative: false, persistent: false }, governingPolicy: { id: 'phase09-requirements-ready', version: '1.0.0', digest: `sha256:${'e'.repeat(64)}` }, evaluator: { id: 'sdlc.requirements-ready', version: '1.0.0', digest: `sha256:${'f'.repeat(64)}` } }],
  'x-negativeExamples': [
    { name: 'repository-binding', data: { repository: { namespace: 'team', logicalId: 'repo', recordId: 'repo-v1', version: 1 } }, reason: 'additionalProperties=false rejects repository-scoped authority.' },
    { name: 'missing-criterion', data: { requirements: [{ status: 'finalized', criteria: [] }] }, reason: 'Finalized requirements require at least one acceptance criterion.' },
    { name: 'risk-not-continue', data: { riskEvaluation: { disposition: 'require-human-review' } }, reason: 'Only P9-21 continue permits readiness; runtime rejection is also enforced.' },
  ],
};

export class RequirementsReadyContractError extends Error {
  constructor(reasonCode, message) { super(message); this.name = 'RequirementsReadyContractError'; this.code = `SDLC_REQUIREMENTS_READY_${reasonCode}`; this.reasonCode = reasonCode; }
}

export function evaluateRequirementsReady(input) {
  const normalized = normalizeInput(input);
  const blockers = [];
  const warnings = [];
  if (!normalized.product.current || normalized.product.status !== 'active') blockers.push(reason('PRODUCT_STALE_OR_INACTIVE', 'Product boundary is not the current active version.', normalized.product.ref));
  for (const requirement of normalized.requirements) {
    if (!requirement.current) blockers.push(reason('REQUIREMENT_STALE', 'Requirement is not the current exact version.', requirement.ref));
    if (requirement.status !== 'finalized') blockers.push(reason('REQUIREMENT_NOT_FINALIZED', 'Requirement is not finalized.', requirement.ref));
    if (requirement.criteria.length === 0) blockers.push(reason('ACCEPTANCE_CRITERIA_MISSING', 'Requirement has no acceptance criteria.', requirement.ref));
  }
  for (const issue of normalized.planningIssues) {
    if (!issue.current) { blockers.push(reason('PLANNING_ISSUE_STALE', 'Planning issue is not the current exact version.', issue.ref)); continue; }
    const unresolved = !['resolved', 'rejected', 'superseded'].includes(issue.state);
    if (!unresolved) continue;
    const item = reason(`PLANNING_ISSUE_${issue.kind.toUpperCase()}_${issue.state.toUpperCase()}`, `Planning issue remains ${issue.state}.`, issue.ref);
    if (issue.materiality === 'blocking' && issue.affectedGates.includes('requirements-ready')) blockers.push(item); else warnings.push(item);
  }
  if (normalized.riskEvaluation.status !== 'evaluated' || normalized.riskEvaluation.disposition !== 'continue') blockers.push(reason('RISK_NOT_READY', 'Risk policy disposition does not permit requirements readiness.'));
  const ready = blockers.length === 0;
  const citations = { product: normalized.product.ref, requirements: normalized.requirements.map((value) => value.ref), planningIssues: normalized.planningIssues.map((value) => value.ref), riskPolicy: normalized.riskEvaluation.policy, riskEvaluationDigest: normalized.riskEvaluation.dependencyDigest, governingPolicy: normalized.governingPolicy, evaluator: normalized.evaluator };
  return freeze({ status: ready ? 'ready' : 'not-ready', gate: 'requirements-ready', blockers, warnings, citations, inputDigest: digest(normalized), authoritative: false, persistent: false, repoLess: true, repositoryBinding: false, workflowEligible: false, architectureReady: false, testStrategyReady: false, executionAuthorized: false });
}

function normalizeInput(input) {
  if (!isObject(input)) fail('INPUT_INVALID', 'Requirements-ready input must be an object.');
  const allowed = new Set(['product', 'requirements', 'planningIssues', 'riskEvaluation', 'governingPolicy', 'evaluator']);
  if (Object.keys(input).some((key) => !allowed.has(key))) fail('UNKNOWN_FIELD', 'Requirements-ready input contains an unsupported authority or repository field.');
  if (!isObject(input.product) || !Array.isArray(input.requirements) || !Array.isArray(input.planningIssues) || !isObject(input.riskEvaluation)) fail('INPUT_INVALID', 'Product, requirements, planning issues, and risk evaluation are required.');
  const product = { ref: exactRef(input.product.ref, 'product.ref'), current: input.product.current === true, status: input.product.status };
  const requirements = input.requirements.map(normalizeRequirement);
  const planningIssues = input.planningIssues.map(normalizeIssue);
  const riskEvaluation = normalizeRisk(input.riskEvaluation);
  const governingPolicy = identity(input.governingPolicy, 'governingPolicy'); const evaluator = identity(input.evaluator, 'evaluator');
  return { product, requirements, planningIssues, riskEvaluation, governingPolicy, evaluator };
}
function normalizeRequirement(value) { if (!isObject(value)) fail('REQUIREMENT_INVALID', 'Requirement must be an object.'); const ref = exactRef(value.ref, 'requirement.ref'); const criteria = Array.isArray(value.criteria) ? value.criteria.map((criterion) => { if (!isObject(criterion) || !nonEmpty(criterion.id) || !nonEmpty(criterion.statement)) fail('ACCEPTANCE_CRITERIA_MISSING', 'Every acceptance criterion requires an id and statement.'); return { id: criterion.id.trim(), statement: criterion.statement.trim() }; }) : []; if (new Set(criteria.map((item) => item.id)).size !== criteria.length) fail('REQUIREMENT_INVALID', 'Requirement criteria must be unique.'); return { ref, current: value.current === true, status: value.status, criteria }; }
function normalizeIssue(value) { if (!isObject(value)) fail('PLANNING_ISSUE_INVALID', 'Planning issue must be an object.'); return { ref: exactRef(value.ref, 'planningIssue.ref'), current: value.current === true, kind: value.kind, state: value.state, materiality: value.materiality, affectedGates: Array.isArray(value.affectedGates) ? [...value.affectedGates].sort() : [] }; }
function normalizeRisk(value) { if (!isObject(value)) fail('RISK_INVALID', 'Risk evaluation is required.'); const result = { status: value.status, disposition: value.disposition, classification: value.classification, policy: identity(value.policy, 'riskEvaluation.policy'), dependencyDigest: value.dependencyDigest, authoritative: value.authoritative, persistent: value.persistent }; if (result.authoritative !== false || result.persistent !== false || !DIGEST.test(result.dependencyDigest ?? '')) fail('RISK_INVALID', 'Risk evaluation must be exact, non-authoritative, non-persistent, and digestable.'); return result; }
function identity(value, field) { if (!isObject(value) || !nonEmpty(value.id) || !nonEmpty(value.version) || !DIGEST.test(value.digest ?? '')) fail('IDENTITY_INVALID', `${field} requires id, version, and a full SHA-256 digest.`); return { id: value.id.trim(), version: value.version.trim(), digest: value.digest }; }
function exactRef(value, field) { if (!isObject(value) || !nonEmpty(value.namespace) || !nonEmpty(value.logicalId) || !nonEmpty(value.recordId) || !Number.isInteger(value.version) || value.version < 1) fail('REFERENCE_INVALID', `${field} requires an exact immutable reference.`); return { namespace: value.namespace.trim(), logicalId: value.logicalId.trim(), recordId: value.recordId.trim(), version: value.version }; }
function reason(code, message, ref) { return Object.freeze({ code, message, ...(ref ? { ref } : {}) }); }
function digest(value) { return `sha256:${createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex')}`; }
function canonicalJson(value) { if (value === null || typeof value === 'boolean' || typeof value === 'string' || typeof value === 'number') return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`; }
function freeze(value) { return Object.freeze({ ...value, blockers: Object.freeze(value.blockers), warnings: Object.freeze(value.warnings), citations: Object.freeze({ ...value.citations, requirements: Object.freeze(value.citations.requirements), planningIssues: Object.freeze(value.citations.planningIssues) }) }); }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function fail(code, message) { throw new RequirementsReadyContractError(code, message); }

export { ISSUE_KINDS, ISSUE_STATES, MATERIALITIES };