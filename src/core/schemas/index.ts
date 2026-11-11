export {
  SchemaService,
  SchemaNotFoundError,
  SchemaServiceValidationError,
  SchemaModuleCompatibilityError,
  type SchemaPayload,
  type SchemaRecord,
  type RegisterSchemaInput,
  type RegisterSchemaResult,
} from './SchemaService.js';

export {
  SchemaValidator,
  type SchemaValidatorOptions,
  type SchemaValidationIssue,
  type SchemaValidationResult,
} from './SchemaValidator.js';

export {
  SchemaResolver,
  type ResolveSchemaOptions,
  type ValidateRecordResult,
} from './SchemaResolver.js';

export {
  SchemaValidationError,
  type SchemaValidationErrorDetails,
} from './SchemaValidationError.js';

export {
  SchemaRevalidationService,
  SchemaCompatibilityError,
  type SchemaRevalidationReport,
  type SchemaRevalidationFinding,
} from './SchemaRevalidationService.js';

export {
  DefinitionArtifactAuditor,
  definitionArtifactPathSegments,
  isDefinitionArtifactPath,
  type DefinitionArtifactAuditIssue,
  type DefinitionArtifactAuditReport,
} from './DefinitionArtifactAuditor.js';

export {
  ModuleCatalogError,
  getInstallableArtifactPaths,
  getInstallableDefinitions,
  moduleInstallStatuses,
  readModuleCatalog,
  resolveCatalogArtifact,
  type ModuleCatalog,
  type ModuleCatalogDefinitionKind,
  type ModuleCatalogEntry,
  type ModuleInstallStatus,
} from './ModuleCatalog.js';
