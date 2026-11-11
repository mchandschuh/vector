import { createHash } from 'node:crypto';
import type { AgentToolDefinition } from './domainModule.js';
import type { RuntimeModuleIdentity } from './moduleIdentity.js';

const SECRET_KEY = /password|secret|token|api[_-]?key|credential|private[_-]?key|authorization|cookie/i;
const FORBIDDEN_KEY = /command|shell|exec|database|storage|transaction|url|endpoint|credential|secret|token/i;
const PROMPT_TEMPLATE = /\$\{|\{\{|\}\}|<%|%>/;
const PROMPT_SECRET = /password|secret|token|api[_-]?key|credential|private[_-]?key|authorization|cookie/i;
const PROMPT_AUTHORITY = /\b(command|shell|database|storage|transaction|url|endpoint|credential|lease|queue|dispatch|approve|accept|execute|filesystem|network)\b/i;
const PROMPT_MAX_BYTES = 4096;
const DOCUMENTATION_MAX_BYTES = 8_192;
const DOCUMENTATION_SECRET = /password|secret|token|api[_-]?key|credential|private[_-]?key|authorization|cookie/i;
const DOCUMENTATION_AUTHORITY = /\b(raw (?:lease|database) token|database credential|execute arbitrary)\b/i;

export function validateAgentToolDefinitions(definitions: readonly AgentToolDefinition[] | undefined, source: RuntimeModuleIdentity, availableProfiles: ReadonlySet<string> = new Set()): void {
  const values = definitions ?? [];
  const ids = new Set<string>();
  for (const definition of values) {
    if (ids.has(definition.operationId)) throw new Error(`AGENT_TOOL_DUPLICATE_OPERATION_ID:${definition.operationId}`);
    ids.add(definition.operationId);
  }
  for (const definition of values) {
    if (definition.descriptorApiVersion !== 1 || !definition.description.trim() || definition.description.length > 2000 || typeof definition.systemPromptFragment !== 'string' || !definition.systemPromptFragment.trim() || Buffer.byteLength(definition.systemPromptFragment, 'utf8') > PROMPT_MAX_BYTES || PROMPT_TEMPLATE.test(definition.systemPromptFragment) || PROMPT_SECRET.test(definition.systemPromptFragment) || PROMPT_AUTHORITY.test(definition.systemPromptFragment)) throw new Error(`AGENT_TOOL_DESCRIPTOR_CONTRACT_INVALID:${definition.operationId}`);
    validateDocumentation(definition, ids);
    if (definition.moduleId !== source.moduleId || definition.moduleVersion !== source.moduleVersion) throw new Error(`AGENT_TOOL_MODULE_IDENTITY_MISMATCH:${definition.operationId}`);
    if (definition.sourceIntegrity !== undefined && definition.sourceIntegrity !== source.sourceIntegrity) throw new Error(`AGENT_TOOL_SOURCE_INTEGRITY_MISMATCH:${definition.operationId}`);
    if (!definition.operationId.trim() || !definition.profileId.trim() || !definition.executorFactoryId.trim() || !Number.isInteger(definition.profileDeclarationVersion) || definition.profileDeclarationVersion < 1) throw new Error(`AGENT_TOOL_IDENTITY_INVALID:${definition.operationId}`);
    if (!new RegExp(`^${escapeRegExp(definition.moduleId)}\\.[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.v[0-9]+$`).test(definition.executorFactoryId)) throw new Error(`AGENT_TOOL_EXECUTOR_FACTORY_INVALID:${definition.operationId}`);
    if (availableProfiles.size > 0 && !availableProfiles.has(`${definition.profileId}:${definition.profileDeclarationVersion}`)) throw new Error(`AGENT_TOOL_PROFILE_UNAVAILABLE:${definition.operationId}`);
    if (!Array.isArray(definition.requiredCapabilityIds) || definition.requiredCapabilityIds.length === 0 || new Set(definition.requiredCapabilityIds).size !== definition.requiredCapabilityIds.length || definition.requiredCapabilityIds.some((id) => !id.trim())) throw new Error(`AGENT_TOOL_CAPABILITIES_INVALID:${definition.operationId}`);
    if (!['read-only', 'mutating'].includes(definition.mutability)) throw new Error(`AGENT_TOOL_MUTABILITY_INVALID:${definition.operationId}`);
    validateSchema(definition.requestSchema, `${definition.operationId}:request`); validateSchema(definition.resultSchema, `${definition.operationId}:result`); validateRequestParameterDescriptions(definition.requestSchema, `${definition.operationId}:request`);
    const policy = definition.redactionPolicy;
    if (!policy || !Number.isInteger(policy.maxInputBytes) || policy.maxInputBytes < 1 || !Number.isInteger(policy.maxOutputBytes) || policy.maxOutputBytes < 1 || !Array.isArray(policy.redactKeys) || policy.redactKeys.some((key) => !key.trim())) throw new Error(`AGENT_TOOL_REDACTION_POLICY_INVALID:${definition.operationId}`);
    if (policy.redactKeys.some((key) => SECRET_KEY.test(key))) throw new Error(`AGENT_TOOL_SECRET_POLICY_INVALID:${definition.operationId}`);
    if (!definition.scopeRequirements || Object.values(definition.scopeRequirements).some((value) => value !== true)) throw new Error(`AGENT_TOOL_SCOPE_POLICY_INVALID:${definition.operationId}`);
    if (!definition.deniedAuthority || Object.values(definition.deniedAuthority).some((value) => value !== false)) throw new Error(`AGENT_TOOL_AUTHORITY_POLICY_INVALID:${definition.operationId}`);
    if (!/^sha256:[0-9a-f]{64}$/.test(definition.descriptorDigest) || definition.descriptorDigest !== descriptorDigest(definition)) throw new Error(`AGENT_TOOL_DESCRIPTOR_DIGEST_INVALID:${definition.operationId}`);
    rejectForbiddenKeys(definition.requestSchema, `${definition.operationId}:requestSchema`, false); rejectForbiddenKeys(definition.resultSchema, `${definition.operationId}:resultSchema`, true);
  }
}
function descriptorDigest(definition: AgentToolDefinition): `sha256:${string}` { const { descriptorDigest: _digest, ...value } = definition; return `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`; }
function canonical(value: unknown): string { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value as Record<string, unknown>).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`; }
function validateSchema(schema: Readonly<Record<string, unknown>>, name: string): void { if (!schema || schema.$schema !== 'https://json-schema.org/draft/2020-12/schema' || typeof schema.title !== 'string' || !schema.title.trim() || typeof schema.description !== 'string' || !schema.description.trim() || schema.type !== 'object' || schema.additionalProperties !== false) throw new Error(`AGENT_TOOL_SCHEMA_INVALID:${name}`); }
function validateDocumentation(definition: AgentToolDefinition, ids: ReadonlySet<string>): void {
  const documentation = definition.documentation;
  if (!documentation || documentation.apiVersion !== 1 || !text(documentation.summary, 2000) || !text(documentation.whenToUse, 2000) || (documentation.whenNotToUse !== undefined && !text(documentation.whenNotToUse, 2000)) || !Array.isArray(documentation.usages) || documentation.usages.length < 1 || documentation.usages.length > 8 || documentation.usages.some((usage) => !text(usage, 1000)) || !Array.isArray(documentation.relatedOperationIds) || new Set(documentation.relatedOperationIds).size !== documentation.relatedOperationIds.length || documentation.relatedOperationIds.some((operationId) => !text(operationId, 200))) throw new Error(`AGENT_TOOL_DOCUMENTATION_INVALID:${definition.operationId}`);
  for (const operationId of documentation.relatedOperationIds) if (operationId === definition.operationId || !operationId.startsWith(`${definition.moduleId}.`) || !ids.has(operationId) && !/^.+\.[a-z0-9-]+(?:\.[a-z0-9-]+)*@\d+$/.test(operationId)) throw new Error(`AGENT_TOOL_RELATED_OPERATION_INVALID:${definition.operationId}`);
  const serialized = JSON.stringify(documentation);
  if (Buffer.byteLength(serialized, 'utf8') > DOCUMENTATION_MAX_BYTES || DOCUMENTATION_SECRET.test(serialized) || DOCUMENTATION_AUTHORITY.test(serialized)) throw new Error(`AGENT_TOOL_DOCUMENTATION_UNSAFE:${definition.operationId}`);
}
function validateRequestParameterDescriptions(schema: unknown, path: string): void {
  if (Array.isArray(schema)) return schema.forEach((value, index) => validateRequestParameterDescriptions(value, `${path}[${index}]`));
  if (!schema || typeof schema !== 'object') return;
  const value = schema as Record<string, unknown>;
  if (value.properties && typeof value.properties === 'object' && !Array.isArray(value.properties)) for (const [key, property] of Object.entries(value.properties as Record<string, unknown>)) {
    const field = property as Record<string, unknown>;
    if (!property || typeof property !== 'object' || typeof field.description !== 'string' || !field.description.trim()) throw new Error(`AGENT_TOOL_PARAMETER_DESCRIPTION_MISSING:${path}.properties.${key}`);
    validateRequestParameterDescriptions(field, `${path}.properties.${key}`);
  }
  if (value.items) validateRequestParameterDescriptions(value.items, `${path}.items`);
  for (const branch of ['allOf', 'anyOf', 'oneOf', 'prefixItems']) if (value[branch]) validateRequestParameterDescriptions(value[branch], `${path}.${branch}`);
}
function text(value: unknown, maxLength: number): value is string { return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength; }
function rejectForbiddenKeys(value: unknown, path: string, allowNegativeExecutionEvidence: boolean): void { if (Array.isArray(value)) return value.forEach((item, index) => rejectForbiddenKeys(item, `${path}[${index}]`, false)); if (!value || typeof value !== 'object') return; for (const [key, child] of Object.entries(value)) { const allowedNegativeExecutionEvidence = allowNegativeExecutionEvidence && path.endsWith(':resultSchema.properties') && key === 'executionEvidence' && isNegativeExecutionEvidenceSchema(child); if (FORBIDDEN_KEY.test(key) && !allowedNegativeExecutionEvidence) throw new Error(`AGENT_TOOL_FORBIDDEN_FIELD:${path}.${key}`); const descendForNegativeExecutionEvidence = allowNegativeExecutionEvidence && path.endsWith(':resultSchema') && key === 'properties'; rejectForbiddenKeys(child, `${path}.${key}`, descendForNegativeExecutionEvidence); } }
function isNegativeExecutionEvidenceSchema(value: unknown): boolean { return Boolean(value && typeof value === 'object' && !Array.isArray(value) && Object.hasOwn(value, 'const') && (value as { const?: unknown }).const === false && Object.keys(value).every((key) => key === 'const' || key === 'description') && ((value as { description?: unknown }).description === undefined || typeof (value as { description?: unknown }).description === 'string')); }
function escapeRegExp(value: string): string { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
