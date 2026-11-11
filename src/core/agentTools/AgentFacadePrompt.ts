import type { WorkflowAttemptManifest, WorkflowToolManifestEntry } from '../workflow/WorkflowAttemptManifestService.js';
import { facadeFailureSchema, facadeHelpRequestSchema, facadeHelpResultSchema } from './AgentToolFacade.js';

export const DEFAULT_AGENT_FACADE_PROMPT_MAX_BYTES = 32_000;
export const AGENT_FACADE_PROMPT_TOO_LARGE = 'AGENT_FACADE_PROMPT_TOO_LARGE';
export const AGENT_FACADE_PROMPT_SCHEMA_INVALID = 'AGENT_FACADE_PROMPT_SCHEMA_INVALID';

export interface AgentFacadePromptInput {
  readonly manifest: Pick<WorkflowAttemptManifest, 'tools'>;
  readonly baseSystemPrompt: string;
  readonly transientPrompt: string;
  readonly maxBytes?: number;
}

/**
 * Renders the exact selected facade contract for the model. The manifest is the
 * authority boundary: this function cannot discover or render descriptors that were
 * not admitted to the attempt.
 */
export function renderAgentFacadeSystemPrompt(input: AgentFacadePromptInput): string {
  if (typeof input.baseSystemPrompt !== 'string' || typeof input.transientPrompt !== 'string') throw new Error(`${AGENT_FACADE_PROMPT_SCHEMA_INVALID}:PROMPT_INPUT`);
  const maxBytes = input.maxBytes ?? DEFAULT_AGENT_FACADE_PROMPT_MAX_BYTES;
  if (!Number.isInteger(maxBytes) || maxBytes < 1) throw new Error(`${AGENT_FACADE_PROMPT_SCHEMA_INVALID}:PROMPT_BOUND`);
  const tools = input.manifest.tools.slice().sort((left, right) => left.operationId.localeCompare(right.operationId));
  const prompt = [
    input.baseSystemPrompt,
    input.transientPrompt,
    '## Agent facade contract',
    'JSON is the only valid tool-call encoding. Call only operations listed below. The host remains authoritative and independently validates authorization, scope, lease, request, and result data.',
    renderSchemaBlock('agent.facade.help@1', 'request', facadeHelpRequestSchema),
    renderSchemaBlock('agent.facade.help@1', 'success result', facadeHelpResultSchema),
    renderSchemaBlock('agent.facade', 'shared expected failure result', facadeFailureSchema),
    ...tools.map(renderTool),
  ].filter((section) => section.length > 0).join('\n\n');
  if (byteLength(prompt) > maxBytes) throw new Error(`${AGENT_FACADE_PROMPT_TOO_LARGE}:${maxBytes}`);
  return prompt;
}

/** Stable JSON serialization preserves every schema keyword while removing insertion-order drift. */
export function canonicalFacadePromptJson(value: unknown): string {
  try {
    return canonical(value);
  } catch {
    throw new Error(AGENT_FACADE_PROMPT_SCHEMA_INVALID);
  }
}

function renderTool(tool: WorkflowToolManifestEntry): string {
  const requestSchema = tool.requestSchema ?? closedEmptySchema(`${tool.operationId} request`);
  const resultSchema = tool.resultSchema ?? closedEmptySchema(`${tool.operationId} result`);
  const description = typeof tool.description === 'string' && tool.description.trim() ? tool.description : `Selected operation ${tool.operationId}.`;
  const systemPromptFragment = typeof tool.systemPromptFragment === 'string' && tool.systemPromptFragment.trim() ? tool.systemPromptFragment : 'Use only the exact bounded input and declared result contract for this selected operation.';
  const documentation = tool.documentation;
  const guidance = [
    `### ${tool.operationId}`,
    `Provider tool name: ${providerToolName(tool.operationId)}`,
    `Description: ${description}`,
    `Mutability: ${tool.mutability ?? 'read-only'}`,
    `Static guidance: ${systemPromptFragment}`,
    ...(documentation ? [`Summary: ${documentation.summary}`, `When to use: ${documentation.whenToUse}`, ...documentation.usages.map((usage) => `Usage: ${usage}`), ...(documentation.whenNotToUse ? [`When not to use: ${documentation.whenNotToUse}`] : []), ...(documentation.relatedOperationIds.length ? [`Related selected-operation hints: ${documentation.relatedOperationIds.join(', ')}`] : [])] : []),
    renderSchemaBlock(tool.operationId, 'request', requestSchema),
    renderSchemaBlock(tool.operationId, 'success result', resultSchema),
  ];
  return guidance.join('\n');
}

function renderSchemaBlock(operationId: string, kind: string, schema: Readonly<Record<string, unknown>>): string {
  return `#### ${operationId} ${kind} JSON Schema\n\`\`\`json\n${canonicalFacadePromptJson(schema)}\n\`\`\``;
}

function closedEmptySchema(title: string): Record<string, unknown> {
  return { $schema: 'https://json-schema.org/draft/2020-12/schema', title, description: 'Closed empty request or result used only when an older manifest fixture omits its optional schema.', type: 'object', additionalProperties: false };
}

function providerToolName(operationId: string): string {
  const normalized = operationId.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase();
  return `vdb_${normalized || 'operation'}`;
}

function byteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

function canonical(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return JSON.stringify(value);
  if (value === undefined) return 'null';
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (typeof value !== 'object') throw new Error('UNSUPPORTED_SCHEMA_VALUE');
  return `{${Object.entries(value as Record<string, unknown>).filter(([, child]) => child !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`;
}