import { REQUEST_SCHEMA, type ILlmProvider, type LlmRequest, type LlmResponse } from 'llm';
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
    let response: LlmResponse;
    try {
      response = await this.provider.complete(request.llm);
    } catch {
      return failed(request.sessionId, 'provider-error');
    }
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

function failed(sessionId: string, reason: string): AgentSessionRawCompletion {
  return { status: 'provider-failed', sessionId, finishReason: reason };
}