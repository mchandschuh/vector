import { ModuleConflictError, ModuleInstallationInUseError, ModuleIntegrityError, ModuleSourceRejectedError, ModuleUnavailableError, ModuleUpgradeCompatibilityError } from '../modules/moduleErrors.js';
import { DomainValidationError, RelationshipContractError } from '../relationships/domainErrors.js';
import { RegistryCollisionError } from './RegistryCollisionError.js';
import { AssertionContractError, AssertionNotFoundError } from '../assertions/errors.js';
import { MutationPlanConflictError, MutationPlanValidationError } from '../mutations/errors.js';
import { WorkflowCapabilityUnavailableError, WorkflowTargetContractError, WorkflowTargetRegistrationConflictError } from '../workflow/errors.js';
import { CommandAuthorityError } from '../cli/commandAuthority.js';

/**
 * Error code definitions for vdb errors.
 */
export const VdbErrorCode = {
  // General errors
  UNKNOWN: 'UNKNOWN',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  NOT_FOUND: 'NOT_FOUND',
  NAMESPACE_NOT_FOUND: 'NAMESPACE_NOT_FOUND',
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  ALREADY_EXISTS: 'ALREADY_EXISTS',
  PERMISSION_DENIED: 'PERMISSION_DENIED',

  // Storage errors
  STORAGE_ERROR: 'STORAGE_ERROR',
  STORAGE_CONNECTION_FAILED: 'STORAGE_CONNECTION_FAILED',
  STORAGE_MIGRATION_FAILED: 'STORAGE_MIGRATION_FAILED',
  TRANSFER_VALIDATION_FAILED: 'TRANSFER_VALIDATION_FAILED',

  // Embedding errors
  EMBEDDING_ERROR: 'EMBEDDING_ERROR',
  EMBEDDING_PROVIDER_ERROR: 'EMBEDDING_PROVIDER_ERROR',
  EMBEDDING_RATE_LIMITED: 'EMBEDDING_RATE_LIMITED',
  EMBEDDING_MODEL_UNAVAILABLE: 'EMBEDDING_MODEL_UNAVAILABLE',

  // Search errors
  SEARCH_ERROR: 'SEARCH_ERROR',
  SEARCH_INVALID_QUERY: 'SEARCH_INVALID_QUERY',

  // Schema errors
  SCHEMA_ERROR: 'SCHEMA_ERROR',
  SCHEMA_VALIDATION_FAILED: 'SCHEMA_VALIDATION_FAILED',
  SCHEMA_NOT_FOUND: 'SCHEMA_NOT_FOUND',

  // Command errors
  COMMAND_ERROR: 'COMMAND_ERROR',
  COMMAND_SCHEMA_VALIDATION_FAILED: 'COMMAND_SCHEMA_VALIDATION_FAILED',
  COMMAND_NOT_FOUND: 'COMMAND_NOT_FOUND',
  COMMAND_AUTHORITY_DENIED: 'COMMAND_AUTHORITY_DENIED',

  // Evidence errors
  EVIDENCE_REQUIRED: 'EVIDENCE_REQUIRED',
  EVIDENCE_INVALID: 'EVIDENCE_INVALID',

  // Versioning errors
  VERSION_ERROR: 'VERSION_ERROR',
  VERSION_CONFLICT: 'VERSION_CONFLICT',
  VERSION_NOT_FOUND: 'VERSION_NOT_FOUND',
  CONCURRENT_MODIFICATION: 'CONCURRENT_MODIFICATION',

  // Relationship errors
  RELATIONSHIP_ERROR: 'RELATIONSHIP_ERROR',
  RELATIONSHIP_INVALID: 'RELATIONSHIP_INVALID',
  RELATIONSHIP_CYCLE_DETECTED: 'RELATIONSHIP_CYCLE_DETECTED',
  DOMAIN_VALIDATION_FAILED: 'DOMAIN_VALIDATION_FAILED',
  RELATIONSHIP_CONTRACT_INVALID: 'RELATIONSHIP_CONTRACT_INVALID',
  DEFINITION_INVALID: 'DEFINITION_INVALID',

  // Domain module errors
  MODULE_UNAVAILABLE: 'MODULE_UNAVAILABLE',
  MODULE_SOURCE_REJECTED: 'MODULE_SOURCE_REJECTED',
  MODULE_INTEGRITY_INVALID: 'MODULE_INTEGRITY_INVALID',
  MODULE_CONFLICT: 'MODULE_CONFLICT',
  MODULE_INSTALLATION_IN_USE: 'MODULE_INSTALLATION_IN_USE',
  MODULE_UPGRADE_COMPATIBILITY_REQUIRED: 'MODULE_UPGRADE_COMPATIBILITY_REQUIRED',
  REGISTRY_COLLISION: 'REGISTRY_COLLISION',
  ASSERTION_CONTRACT_INVALID: 'ASSERTION_CONTRACT_INVALID',
  ASSERTION_NOT_FOUND: 'ASSERTION_NOT_FOUND',
  MUTATION_PLAN_INVALID: 'MUTATION_PLAN_INVALID',
  MUTATION_PLAN_CONFLICT: 'MUTATION_PLAN_CONFLICT',
  EVIDENCE_APPLICABILITY_REJECTED: 'EVIDENCE_APPLICABILITY_REJECTED',
  RETENTION_DEPENDENCY_BLOCKED: 'RETENTION_DEPENDENCY_BLOCKED',
  WORKFLOW_CAPABILITY_UNAVAILABLE: 'WORKFLOW_CAPABILITY_UNAVAILABLE',
  WORKFLOW_CONTRACT_INVALID: 'WORKFLOW_CONTRACT_INVALID',
  WORKFLOW_TARGET_REGISTRATION_CONFLICT: 'WORKFLOW_TARGET_REGISTRATION_CONFLICT',

  // Cross-namespace errors (Phase 04)
  CROSS_NAMESPACE_ENDPOINT_INVALID: 'CROSS_NAMESPACE_ENDPOINT_INVALID',
  CROSS_NAMESPACE_ASSERTION_REJECTED: 'CROSS_NAMESPACE_ASSERTION_REJECTED',
} as const;

export type VdbErrorCode = typeof VdbErrorCode[keyof typeof VdbErrorCode];

/**
 * Mapped error with code and user-friendly message.
 */
export interface MappedError {
  code: VdbErrorCode;
  message: string;
  details?: unknown;
  cause?: unknown;
}

/** Safe classification for PostgreSQL errors; raw server text is intentionally excluded. */
export interface PostgresErrorClassification {
  readonly kind: 'retryable' | 'unique' | 'unexpected';
  readonly sqlState: string;
  readonly constraint?: string;
}

/** Returns only stable PostgreSQL metadata suitable for service decisions, never a public message. */
export function classifyPostgresError(error: unknown): PostgresErrorClassification | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const candidate = error as { code?: unknown; constraint?: unknown };
  if (typeof candidate.code !== 'string' || !/^[0-9A-Z]{5}$/.test(candidate.code)) return undefined;
  if (candidate.code === '40P01' || candidate.code === '40001') return { kind: 'retryable', sqlState: candidate.code };
  if (candidate.code === '23505') return { kind: 'unique', sqlState: candidate.code, constraint: typeof candidate.constraint === 'string' ? candidate.constraint : undefined };
  return { kind: 'unexpected', sqlState: candidate.code };
}

export function isRetryablePostgresError(error: unknown): boolean {
  return classifyPostgresError(error)?.kind === 'retryable';
}

/**
 * Error mapper for translating errors to user-friendly messages.
 */
export interface ErrorMapper {
  /**
   * Map an error to a user-friendly error.
   * @param error The original error
   * @returns Mapped error with code and message
   */
  map(error: unknown): MappedError;

  /**
   * Get a human-readable message for an error code.
   * @param code The error code
   * @returns Human-readable message
   */
  getMessage(code: VdbErrorCode): string;
}

/**
 * Default error mapper implementation.
 */
export class DefaultErrorMapper implements ErrorMapper {
  map(error: unknown): MappedError {
    // Typed expected failures take precedence over legacy string heuristics.
    // Their public envelope code is selected only from their class/classification.
    if (error instanceof ModuleUnavailableError) return this.typed(VdbErrorCode.MODULE_UNAVAILABLE, error);
    if (error instanceof ModuleSourceRejectedError) return this.typed(VdbErrorCode.MODULE_SOURCE_REJECTED, error);
    if (error instanceof ModuleIntegrityError) return this.typed(VdbErrorCode.MODULE_INTEGRITY_INVALID, error);
    if (error instanceof ModuleConflictError) return this.typed(VdbErrorCode.MODULE_CONFLICT, error);
    if (error instanceof ModuleInstallationInUseError) return this.typed(VdbErrorCode.MODULE_INSTALLATION_IN_USE, error);
    if (error instanceof ModuleUpgradeCompatibilityError) return this.typed(VdbErrorCode.MODULE_UPGRADE_COMPATIBILITY_REQUIRED, error);
    if (error instanceof RegistryCollisionError) return this.typed(VdbErrorCode.REGISTRY_COLLISION, error);
    if (error instanceof RelationshipContractError) return this.typed(VdbErrorCode.RELATIONSHIP_CONTRACT_INVALID, error);
    if (error instanceof DomainValidationError) return this.typed(VdbErrorCode.DOMAIN_VALIDATION_FAILED, error);
    if (error instanceof AssertionContractError) return this.typed(VdbErrorCode.ASSERTION_CONTRACT_INVALID, error);
    if (error instanceof AssertionNotFoundError) return this.typed(VdbErrorCode.ASSERTION_NOT_FOUND, error);
    if (error instanceof MutationPlanValidationError) return { code: VdbErrorCode.MUTATION_PLAN_INVALID, message: error.message, details: { issues: error.issues }, cause: error };
    if (error instanceof MutationPlanConflictError) return { code: VdbErrorCode.MUTATION_PLAN_CONFLICT, message: error.message, cause: error };
    if (error instanceof WorkflowCapabilityUnavailableError) return { code: VdbErrorCode.WORKFLOW_CAPABILITY_UNAVAILABLE, message: error.message, details: { reasonCode: error.reasonCode }, cause: error };
    if (error instanceof WorkflowTargetContractError) return { code: VdbErrorCode.WORKFLOW_CONTRACT_INVALID, message: error.message, details: { reasonCode: error.reasonCode }, cause: error };
    if (error instanceof WorkflowTargetRegistrationConflictError) return { code: VdbErrorCode.WORKFLOW_TARGET_REGISTRATION_CONFLICT, message: error.message, cause: error };
    if (error instanceof CommandAuthorityError) return { code: VdbErrorCode.COMMAND_AUTHORITY_DENIED, message: 'The command is not authorized for this endpoint.', details: { command: error.command, commandAuthority: error.commandAuthority, endpointAuthority: error.endpointAuthority }, cause: error };
    const postgres = classifyPostgresError(error);
    if (postgres?.kind === 'retryable') return { code: VdbErrorCode.CONCURRENT_MODIFICATION, message: this.getMessage(VdbErrorCode.CONCURRENT_MODIFICATION), cause: error };
    if (postgres?.kind === 'unique') return { code: VdbErrorCode.ALREADY_EXISTS, message: this.getMessage(VdbErrorCode.ALREADY_EXISTS), cause: error };
    if (postgres?.kind === 'unexpected') return { code: VdbErrorCode.INTERNAL_ERROR, message: this.getMessage(VdbErrorCode.INTERNAL_ERROR), cause: error };
    if (error && typeof error === 'object' && 'code' in error) {
      const typed = error as { code?: unknown; message?: unknown; details?: unknown };
      if (typeof typed.code === 'string' && Object.values(VdbErrorCode).includes(typed.code as VdbErrorCode)) {
        return {
          code: typed.code as VdbErrorCode,
          message: typeof typed.message === 'string' ? typed.message : this.getMessage(typed.code as VdbErrorCode),
          details: typed.details,
          cause: error,
        };
      }
    }

    if (error instanceof Error) {
      // Check for known error patterns
      const message = error.message.toLowerCase();

      if (message.includes('not found') || message.includes('does not exist')) {
        return {
          code: VdbErrorCode.NOT_FOUND,
          message: error.message,
          cause: error,
        };
      }

      if (message.includes('validation')) {
        return {
          code: VdbErrorCode.VALIDATION_FAILED,
          message: error.message,
          cause: error,
        };
      }

      if (message.includes('rate limit')) {
        return {
          code: VdbErrorCode.EMBEDDING_RATE_LIMITED,
          message: error.message,
          cause: error,
        };
      }
    }

    // Unknown raw failures are deliberately sanitized at the public boundary.
    return {
      code: VdbErrorCode.INTERNAL_ERROR,
      message: this.getMessage(VdbErrorCode.INTERNAL_ERROR),
      cause: error,
    };
  }

  private typed(code: VdbErrorCode, error: Error & { details: unknown }): MappedError {
    return { code, message: error.message || this.getMessage(code), details: error.details, cause: error };
  }

  getMessage(code: VdbErrorCode): string {
    const messages: Record<VdbErrorCode, string> = {
      [VdbErrorCode.UNKNOWN]: 'An unknown error occurred',
      [VdbErrorCode.INTERNAL_ERROR]: 'An internal error occurred. Retry the operation or contact an administrator.',
      [VdbErrorCode.NOT_FOUND]: 'The requested resource was not found',
      [VdbErrorCode.NAMESPACE_NOT_FOUND]: 'The requested namespace was not found',
      [VdbErrorCode.VALIDATION_FAILED]: 'Validation failed',
      [VdbErrorCode.ALREADY_EXISTS]: 'The resource already exists',
      [VdbErrorCode.PERMISSION_DENIED]: 'Permission denied',
      [VdbErrorCode.STORAGE_ERROR]: 'A storage error occurred',
      [VdbErrorCode.STORAGE_CONNECTION_FAILED]: 'Failed to connect to the database',
      [VdbErrorCode.STORAGE_MIGRATION_FAILED]: 'Database migration failed',
      [VdbErrorCode.TRANSFER_VALIDATION_FAILED]: 'The transfer document failed validation before any data was written.',
      [VdbErrorCode.EMBEDDING_ERROR]: 'An embedding error occurred',
      [VdbErrorCode.EMBEDDING_PROVIDER_ERROR]: 'The embedding provider returned an error',
      [VdbErrorCode.EMBEDDING_RATE_LIMITED]: 'Rate limited by the embedding provider',
      [VdbErrorCode.EMBEDDING_MODEL_UNAVAILABLE]: 'The embedding model is unavailable',
      [VdbErrorCode.SEARCH_ERROR]: 'A search error occurred',
      [VdbErrorCode.SEARCH_INVALID_QUERY]: 'The search query is invalid',
      [VdbErrorCode.SCHEMA_ERROR]: 'A schema error occurred',
      [VdbErrorCode.SCHEMA_VALIDATION_FAILED]: 'Schema validation failed',
      [VdbErrorCode.SCHEMA_NOT_FOUND]: 'The schema was not found',
      [VdbErrorCode.COMMAND_ERROR]: 'A command error occurred',
      [VdbErrorCode.COMMAND_SCHEMA_VALIDATION_FAILED]: 'Command schema validation failed',
      [VdbErrorCode.COMMAND_NOT_FOUND]: 'The command was not found',
      [VdbErrorCode.COMMAND_AUTHORITY_DENIED]: 'The command is not authorized for this endpoint',
      [VdbErrorCode.EVIDENCE_REQUIRED]: 'Evidence is required for this operation',
      [VdbErrorCode.EVIDENCE_INVALID]: 'The provided evidence is invalid',
      [VdbErrorCode.VERSION_ERROR]: 'A version error occurred',
      [VdbErrorCode.VERSION_CONFLICT]: 'A version conflict was detected',
      [VdbErrorCode.VERSION_NOT_FOUND]: 'The requested version was not found',
      [VdbErrorCode.CONCURRENT_MODIFICATION]: 'The record was modified concurrently; retry the operation.',
      [VdbErrorCode.RELATIONSHIP_ERROR]: 'A relationship error occurred',
      [VdbErrorCode.RELATIONSHIP_INVALID]: 'The relationship is invalid',
      [VdbErrorCode.RELATIONSHIP_CYCLE_DETECTED]: 'A cycle was detected in the relationship graph',
      [VdbErrorCode.DOMAIN_VALIDATION_FAILED]: 'Domain validation failed',
      [VdbErrorCode.RELATIONSHIP_CONTRACT_INVALID]: 'The relationship violates its governing contract',
      [VdbErrorCode.DEFINITION_INVALID]: 'The governing definition is invalid or unavailable',
      [VdbErrorCode.MODULE_UNAVAILABLE]: 'The required domain module is unavailable',
      [VdbErrorCode.MODULE_SOURCE_REJECTED]: 'The module source was rejected by the trust policy',
      [VdbErrorCode.MODULE_INTEGRITY_INVALID]: 'The module failed integrity verification',
      [VdbErrorCode.MODULE_CONFLICT]: 'Active module installations have conflicting runtime identities',
      [VdbErrorCode.MODULE_INSTALLATION_IN_USE]: 'The module installation still has governed active data',
      [VdbErrorCode.MODULE_UPGRADE_COMPATIBILITY_REQUIRED]: 'The module upgrade requires an explicit compatibility plan',
      [VdbErrorCode.REGISTRY_COLLISION]: 'A module contribution collides with an existing registry owner',
      [VdbErrorCode.ASSERTION_CONTRACT_INVALID]: 'The assertion violates its generic contract',
      [VdbErrorCode.ASSERTION_NOT_FOUND]: 'The requested assertion was not found',
      [VdbErrorCode.MUTATION_PLAN_INVALID]: 'The mutation plan is invalid',
      [VdbErrorCode.MUTATION_PLAN_CONFLICT]: 'The mutation plan idempotency key conflicts with prior content',
      [VdbErrorCode.EVIDENCE_APPLICABILITY_REJECTED]: 'The evidence applicability decision rejected this operation',
      [VdbErrorCode.RETENTION_DEPENDENCY_BLOCKED]: 'The record is retained because immutable evidence depends on its exact version',
      [VdbErrorCode.WORKFLOW_CAPABILITY_UNAVAILABLE]: 'The requested generic Workflow capability is unavailable',
      [VdbErrorCode.WORKFLOW_CONTRACT_INVALID]: 'The Workflow target registration violates its generic contract',
      [VdbErrorCode.WORKFLOW_TARGET_REGISTRATION_CONFLICT]: 'The Workflow target registration conflicts with prior content',
      [VdbErrorCode.CROSS_NAMESPACE_ENDPOINT_INVALID]: 'A cross-namespace endpoint must be a qualified reference; a bare local ID is same-namespace shorthand only.',
      [VdbErrorCode.CROSS_NAMESPACE_ASSERTION_REJECTED]: 'The cross-namespace relationship was rejected by policy or definition.',
    };

    return messages[code] || messages[VdbErrorCode.UNKNOWN];
  }
}