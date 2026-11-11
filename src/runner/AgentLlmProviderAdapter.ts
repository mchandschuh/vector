import { REQUEST_SCHEMA, RESPONSE_SCHEMA, type CompletionOptions, type ILlmProvider, type LlmRequest, type LlmResponse } from 'llm';
import type { QualifiedRecordVersionRef } from '../core/relationships/references.js';
import type { AgentSessionRawCompletion } from '../core/agentWork/finalOutput.js';

const DIGEST = /^sha256:[0-9a-f]{64}$/;

export interface AgentLlmCompletionRequest {
  readonly sessionId: string;
  readonly attemptId: string;
  readonly definitionId: string;
  readonly definitionVersion: string;
  readonly descriptorDigest: `sha256:${string}`;
  readonly target: QualifiedRecordVersionRef;
  readonly inputDigest: `sha256:${string}`;
  readonly outputSchemaDigest?: `sha256:${string}`;
  readonly configurationRoot?: string;
  readonly llm: LlmRequest;
}

export class AgentLlmProviderRequestError extends Error {
  readonly code = 'AGENT_LLM_PROVIDER_REQUEST_INVALID';
  constructor(message: string) {
    super(message);
    this.name = 'AgentLlmProviderRequestError';
  }
}

/**
 * Provider-agnostic completion boundary for one lease-fenced AgentWork attempt.
 *
 * This adapter deliberately does not replace the existing Cline/tool path. It maps the
 * public `ILlmProvider` response into the existing raw AgentWork completion envelope so
 * later lifecycle work can reuse the trusted final-output normalizer.
 */
export class AgentLlmProviderAdapter {
  constructor(private readonly provider: ILlmProvider) {}

  async complete(request: AgentLlmCompletionRequest): Promise<AgentSessionRawCompletion> {
    validateRequest(request);
    let response: unknown;
    try {
      const options: CompletionOptions | undefined = request.configurationRoot ? { configurationRoot: request.configurationRoot } : undefined;
      response = options ? await this.provider.complete(request.llm, options) : await this.provider.complete(request.llm);
    } catch {
      return failed(request.sessionId, 'provider-error');
    }
    if (!isLlmResponse(response)) return failed(request.sessionId, 'malformed-response');
    if (response.status !== 'success' || response.output === null) {
      return failed(request.sessionId, `provider-${response.status}`);
    }
    if (response.output.$type === 'string' && typeof response.output.value === 'string') {
      return {
        status: 'completed',
        sessionId: request.sessionId,
        finishReason: 'completed',
        finalContent: { kind: 'text', text: response.output.value },
      };
    }
    if (!request.outputSchemaDigest || !isRecord(response.output.value)) {
      return failed(request.sessionId, 'structured-output-invalid');
    }
    return {
      status: 'completed',
      sessionId: request.sessionId,
      finishReason: 'completed',
      finalContent: {
        kind: 'native-json',
        value: response.output.value,
        schemaBindingDigest: request.outputSchemaDigest,
      },
    };
  }
}

function validateRequest(request: AgentLlmCompletionRequest): void {
  if (!request || !request.sessionId.trim() || !request.attemptId.trim() || !request.definitionId.trim() || !request.definitionVersion.trim() || !DIGEST.test(request.descriptorDigest) || !DIGEST.test(request.inputDigest) || !validRef(request.target)) {
    throw new AgentLlmProviderRequestError('Agent LLM completion identity is incomplete.');
  }
  if (request.outputSchemaDigest !== undefined && !DIGEST.test(request.outputSchemaDigest)) {
    throw new AgentLlmProviderRequestError('Agent LLM output schema digest is invalid.');
  }
  if (request.llm.schema !== REQUEST_SCHEMA || !request.llm.task.trim() || !request.llm.systemPrompt.trim()) {
    throw new AgentLlmProviderRequestError('Agent LLM request must contain the public request schema, task, and system prompt.');
  }
}

function validRef(ref: QualifiedRecordVersionRef): boolean {
  return Boolean(ref?.namespace?.trim() && ref.logicalId?.trim() && ref.recordId?.trim() && Number.isInteger(ref.version) && ref.version > 0);
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isLlmResponse(value: unknown): value is LlmResponse {
  if (!isRecord(value) || !hasOnlyKeys(value, ['schema', 'status', 'output', 'failedAttempts', 'iterations', 'errors']) || value.schema !== RESPONSE_SCHEMA || !isResponseStatus(value.status) || !Number.isInteger(value.failedAttempts) || (value.failedAttempts as number) < 0 || (value.failedAttempts as number) > 10 || !Number.isInteger(value.iterations) || (value.iterations as number) < 0 || (value.iterations as number) > 10 || !Array.isArray(value.errors) || value.errors.length > 10 || !value.errors.every(isLlmError)) return false;
  if (value.output === null) return true;
  if (!isRecord(value.output) || !hasOnlyKeys(value.output, ['$type', 'schema', 'value']) || typeof value.output.$type !== 'string' || !('schema' in value.output) || !('value' in value.output)) return false;
  if (value.output.$type === 'string') return (value.output.schema === null || isValidSchemaUri(value.output.schema)) && typeof value.output.value === 'string' && value.output.value.length > 0;
  if (!['object', 'array', 'number', 'integer', 'boolean', 'null'].includes(value.output.$type)) return false;
  return isValidStructuredSchema(value.output.schema) && matchesOutputType(value.output.$type, value.output.value);
}

function isValidStructuredSchema(value: unknown): boolean {
  if (typeof value === 'string') return isValidSchemaUri(value);
  return isRecord(value) && hasOnlyKeys(value, ['name', 'path']) && typeof value.name === 'string' && value.name.length > 0 && (value.path === undefined || isValidSchemaPath(value.path));
}

function isValidSchemaUri(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z][A-Za-z0-9+.-]*:\S+$/.test(value);
}

function isValidSchemaPath(value: unknown): value is string {
  return typeof value === 'string'
    && value.length > 0
    && !value.startsWith('/')
    && !/(^|\/)\.\.(\/|$)/.test(value)
    && !/(^|\/)\.env(?:\..*)?(\/|$)/.test(value);
}

function matchesOutputType(type: string, value: unknown): boolean {
  if (type === 'object') return isRecord(value);
  if (type === 'array') return Array.isArray(value);
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (type === 'integer') return Number.isInteger(value);
  if (type === 'boolean') return typeof value === 'boolean';
  return value === null;
}

function hasOnlyKeys(value: Readonly<Record<string, unknown>>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

function isResponseStatus(value: unknown): value is LlmResponse['status'] {
  return value === 'success' || value === 'input_invalid' || value === 'configuration_error' || value === 'provider_error' || value === 'output_invalid' || value === 'attempts_exhausted';
}

function isLlmError(value: unknown): boolean {
  return isRecord(value)
    && hasOnlyKeys(value, ['code', 'message', 'phase'])
    && ['REQUEST_INVALID', 'TASK_SCHEMA_VALIDATION_FAILED', 'SOURCE_RESOLUTION_FAILED', 'CONFIGURATION_INVALID', 'PROVIDER_REQUEST_FAILED', 'OUTPUT_JSON_INVALID', 'OUTPUT_SCHEMA_VALIDATION_FAILED', 'ATTEMPTS_EXHAUSTED', 'OUTPUT_INVALID'].includes(value.code as string)
    && typeof value.message === 'string' && value.message.length > 0 && value.message.length <= 500
    && ['request', 'configuration', 'source-resolution', 'provider', 'output-parsing', 'output-validation', 'retry'].includes(value.phase as string);
}

function failed(sessionId: string, reason: string): AgentSessionRawCompletion {
  return { status: 'provider-failed', sessionId, finishReason: reason };
}