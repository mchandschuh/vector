import type { ModuleRegistry } from '../modules/moduleRegistry.js';
import type { DomainValidationTransaction, DomainViolation, ProposedMutation } from './validation.js';
import { hasBlockingDomainViolations, sortDomainValidators, type DomainValidationResult, type DomainValidationRunner, type DomainValidator } from './validators.js';

/** Runs applicable loaded-module validators in stable order using a read-only transaction view. */
export class RegistryDomainValidationRunner implements DomainValidationRunner {
  constructor(private readonly modules: ModuleRegistry) {}
  selectValidators(mutation: ProposedMutation): readonly DomainValidator[] {
    const owner = mutation.operation === 'relationship-create' ? mutation.relationship.effectiveDefinition.ownerModuleId : mutation.operation === 'relationship-delete' ? mutation.relationship?.effectiveDefinition.ownerModuleId : undefined;
    return sortDomainValidators(this.modules.getAll().filter((loaded) => !owner || loaded.module.id === owner).flatMap((loaded) => (loaded.module.validators ?? []).filter((validator) => validator.moduleId === loaded.module.id)).filter((validator) => isApplicable(validator, mutation)));
  }
  async validateMutation(context: DomainValidationTransaction, mutation: ProposedMutation): Promise<DomainValidationResult> {
    const validators = this.selectValidators(mutation); const violations: DomainViolation[] = [];
    for (const validator of validators) {
      try { violations.push(...await validator.validateMutation(context, mutation)); }
      catch (error) { violations.push({ severity: 'error', code: 'DOMAIN_VALIDATOR_FAILED', message: `Domain validator '${validator.moduleId}/${validator.id}' failed.`, ownerModuleId: validator.moduleId, details: { error: error instanceof Error ? error.message : String(error) } }); }
    }
    return { violations, executedValidatorIds: validators.map((validator) => `${validator.moduleId}/${validator.id}`), hasBlockingViolations: hasBlockingDomainViolations(violations) };
  }
}

function isApplicable(validator: DomainValidator, mutation: ProposedMutation): boolean {
  const appliesTo = validator.appliesTo;
  if (!appliesTo) return true;
  if (appliesTo.operations && !appliesTo.operations.includes(mutation.operation)) return false;
  if (appliesTo.namespaces && !mutationNamespaces(mutation).some((namespace) => appliesTo.namespaces!.includes(namespace))) return false;
  const logicalType = isRecordMutation(mutation) ? mutation.record.logicalType : undefined;
  if (appliesTo.logicalTypes && (!logicalType || !appliesTo.logicalTypes.includes(logicalType))) return false;
  const relationship = isRelationshipMutation(mutation) ? mutation.relationship : undefined;
  if (appliesTo.predicates && (!relationship || !appliesTo.predicates.includes(relationship.predicate))) return false;
  return true;
}

function mutationNamespaces(mutation: ProposedMutation): readonly string[] {
  if (isRecordMutation(mutation)) return [mutation.record.logical.namespace];
  if (!mutation.relationship) return [mutation.namespace];
  return [...new Set([mutation.relationship.source.namespace, mutation.relationship.target.namespace])];
}

function isRecordMutation(mutation: ProposedMutation): mutation is Extract<ProposedMutation, { readonly record: unknown }> {
  return mutation.operation === 'record-create' || mutation.operation === 'record-update' || mutation.operation === 'record-update-transition' || mutation.operation === 'record-delete' || mutation.operation === 'record-restore';
}

function isRelationshipMutation(mutation: ProposedMutation): mutation is Extract<ProposedMutation, { readonly relationship?: unknown }> {
  return mutation.operation === 'relationship-create' || mutation.operation === 'relationship-delete';
}
