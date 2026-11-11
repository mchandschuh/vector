import { VdbErrorCode } from '../contracts/ErrorMapper.js';
import type { SchemaValidationIssue } from './SchemaValidator.js';

export interface SchemaValidationErrorDetails {
  targetLogicalType: string;
  namespace: string;
  schemaLogicalId?: string;
  schemaVersion?: number;
  errors: SchemaValidationIssue[];
}

/** Canonical error emitted when a record payload violates a resolved schema. */
export class SchemaValidationError extends Error {
  readonly code = VdbErrorCode.SCHEMA_VALIDATION_FAILED;

  constructor(readonly details: SchemaValidationErrorDetails) {
    super(
      `Schema validation failed for type '${details.targetLogicalType}' in namespace '${details.namespace}': ` +
      details.errors.map((issue) => `${issue.path} ${issue.message}`).join(', ')
    );
    this.name = 'SchemaValidationError';
  }
}