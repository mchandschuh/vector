import type { Clock } from '../contracts/Clock.js';
import type { IdGenerator } from '../contracts/IdGenerator.js';
import { sameQualifiedRecordVersionRef } from '../relationships/references.js';
import { PROTECTED_LINEAGE_INVERSE_PREDICATE, PROTECTED_LINEAGE_PREDICATE } from '../relationships/relationshipDefinition.js';
import type { StorageProviderTx } from '../contracts/StorageProvider.js';
import type { AssertionInput, AssertionMutationResult, AssertionRepository, AssertionValidationContext, RelationshipAssertion, RelationshipAssertionFacade, RelationshipAssertionQuery, TransactionalAssertionRepository } from './contracts.js';
import { AssertionContractError, AssertionNotFoundError } from './errors.js';
import { TemporalLifecycleService } from '../temporal/TemporalLifecycleService.js';

/** Domain-neutral append-only assertion facade. Persistence is supplied by a repository. */
export class RelationshipAssertionService implements RelationshipAssertionFacade {
  constructor(private readonly repository: AssertionRepository, private readonly ids: IdGenerator, private readonly clock: Clock, private readonly validation?: AssertionValidationContext) {}

  async create(input: AssertionInput, options: { readonly dryRun?: boolean } = {}): Promise<AssertionMutationResult> {
    return this.prepare(input, options, (assertion) => this.repository.create(assertion));
  }

  /** @internal Core-only composition seam for a caller-owned atomic unit of work. */
  async createInTransaction(tx: StorageProviderTx, input: AssertionInput, repository: TransactionalAssertionRepository, options: { readonly dryRun?: boolean } = {}): Promise<AssertionMutationResult> {
    return this.prepare(input, options, (assertion) => repository.createInTransaction(tx, assertion), tx);
  }

  private async prepare(input: AssertionInput, options: { readonly dryRun?: boolean }, persist: (assertion: RelationshipAssertion) => Promise<void>, tx?: StorageProviderTx): Promise<AssertionMutationResult> {
    if (input.temporalTransition) new TemporalLifecycleService().assertTransitionAllowed(input.temporalTransition);
    const issues = validateShape(input);
    if (this.validation) issues.push(...await validateAgainstContext(input, this.validation, tx));
    if (issues.length > 0) throw new AssertionContractError(issues);
    const assertion: RelationshipAssertion = Object.freeze({
      ...input, evidenceRefs: input.evidenceRefs ? Object.freeze([...input.evidenceRefs]) : undefined,
      metadata: input.metadata ? Object.freeze({ ...input.metadata }) : undefined,
      assertionId: this.ids.generate('assert_'), state: 'active', createdAt: this.clock.now(),
    });
    if (!options.dryRun) await persist(assertion);
    return { assertion, receipt: { assertionId: assertion.assertionId, state: assertion.state, source: assertion.source, target: assertion.target, definition: assertion.definition, created: true } };
  }

  async get(assertionId: string): Promise<RelationshipAssertion> {
    const assertion = await this.repository.get(assertionId);
    if (!assertion) throw new AssertionNotFoundError(assertionId);
    return assertion;
  }

  async list(query: RelationshipAssertionQuery = {}): Promise<readonly RelationshipAssertion[]> {
    if (query.limit !== undefined && (!Number.isInteger(query.limit) || query.limit < 1)) throw new AssertionContractError(['query.limit must be a positive integer.']);
    const rows = await this.repository.list(query);
    return [...rows].sort((left, right) => left.namespace.localeCompare(right.namespace) || left.predicate.localeCompare(right.predicate) || left.createdAt.localeCompare(right.createdAt) || left.assertionId.localeCompare(right.assertionId)).slice(0, query.limit);
  }
}

function validateShape(input: AssertionInput): string[] {
  const issues: string[] = [];
  if (!input.namespace.trim()) issues.push('namespace is required.');
  if (!input.predicate.trim()) issues.push('predicate is required.');
  if (input.category !== 'logical' && input.category !== 'evidentiary') issues.push('category must be logical or evidentiary.');
  if (!input.actor.id.trim()) issues.push('actor.id is required.');
  if (!['human', 'agent', 'service'].includes(input.actor.kind)) issues.push('actor.kind must be human, agent, or service.');
  if (!input.definition.definitionLogicalId || input.definition.definitionVersion < 1 || !input.definition.moduleId || !input.definition.moduleVersion) issues.push('immutable definition provenance is required.');
  for (const [name, ref] of [['source', input.source], ['target', input.target]] as const) if ((!input.crossNamespace && ref.namespace !== input.namespace) || !ref.namespace.trim() || !ref.logicalId || !ref.recordId || !Number.isInteger(ref.version) || ref.version < 1) issues.push(`${name} must be an exact record version${input.crossNamespace ? '' : ' in the assertion namespace'}.`);
  if (input.crossNamespace && input.source.namespace === input.target.namespace) issues.push('crossNamespace assertions must name two different endpoint namespaces.');
  if (input.confidence !== undefined && (!Number.isFinite(input.confidence) || input.confidence < 0 || input.confidence > 1)) issues.push('confidence must be between 0 and 1.');
  if (input.snapshotRef && (input.snapshotRef.namespace !== input.namespace || !input.snapshotRef.recordId || input.snapshotRef.version < 1)) issues.push('snapshotRef must be an exact record version in the assertion namespace.');
  if (input.evidenceRefs?.some((ref) => ref.namespace !== input.namespace || !ref.recordId || ref.version < 1)) issues.push('evidenceRefs must be exact record versions in the assertion namespace.');
  if (sameQualifiedRecordVersionRef(input.source, input.target)) issues.push('source and target must not be the same exact record version.');
  return issues;
}

async function validateAgainstContext(input: AssertionInput, context: AssertionValidationContext, tx?: StorageProviderTx): Promise<string[]> {
  const issues: string[] = [];
  const refs = [input.source, input.target, ...(input.evidenceRefs ?? []), ...(input.snapshotRef ? [input.snapshotRef] : [])];
  const records = await Promise.all(refs.map((ref) => context.getRecord(ref, tx)));
  for (let index = 0; index < refs.length; index += 1) {
    const expected = refs[index]; const actual = records[index];
    if (!actual || actual.namespace !== expected.namespace || actual.logicalId !== expected.logicalId || actual.recordId !== expected.recordId || actual.version !== expected.version) issues.push(`exact record reference is unavailable: ${expected.namespace}/${expected.logicalId}/${expected.recordId}@${expected.version}.`);
  }
  const source = records[0]; const target = records[1];
  if (!source || !target) return issues;
  const resolved = await context.resolveDefinition({ namespace: input.namespace, predicate: input.predicate, category: input.category, source, target }, tx);
  const definition = resolved.definition;
  if (definition.predicate !== input.predicate || definition.category !== input.category) issues.push('active definition does not match assertion predicate/category.');
  if (definition.storageMode !== 'asserted') issues.push('active definition does not permit asserted storage.');
  if (resolved.source.namespace !== input.definition.namespace || resolved.source.definitionLogicalId !== input.definition.definitionLogicalId || resolved.source.definitionVersion !== input.definition.definitionVersion || resolved.source.moduleId !== input.definition.moduleId || resolved.source.moduleVersion !== input.definition.moduleVersion) issues.push('assertion definition provenance does not match the active definition.');
  if (definition.ownerModuleId !== 'core') {
    const installation = await context.getModuleInstallation(resolved.source.namespace, definition.ownerModuleId, tx);
    if (!installation || installation.status !== 'active' || installation.version !== definition.ownerModuleVersion) issues.push('definition owner module is unavailable or version-mismatched.');
  }
  if (input.predicate === PROTECTED_LINEAGE_PREDICATE || input.predicate === PROTECTED_LINEAGE_INVERSE_PREDICATE) issues.push('protected lineage predicates cannot be authored as assertions.');
  if (await context.hasDuplicate(input, tx)) issues.push('an identical assertion already exists.');
  return issues;
}