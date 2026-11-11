import type { WorkflowToolManifestEntry } from '../workflow/WorkflowAttemptManifestService.js';
import type { SchemaValidationIssue } from '../schemas/SchemaValidator.js';

export const AGENT_FACADE_HELP_OPERATION_ID = 'agent.facade.help@1';
export const AGENT_FACADE_FAILURE_VERSION = 1 as const;

export interface AgentFacadeCommandHelp {
  readonly operationId: string;
  readonly summary: string;
  readonly description: string;
  readonly usages: readonly string[];
  readonly whenToUse: string;
  readonly whenNotToUse?: string;
  readonly parameters: readonly AgentFacadeParameterHelp[];
  readonly result: { readonly title: string; readonly description: string };
  readonly relatedOperationIds: readonly string[];
}

export interface AgentFacadeParameterHelp {
  readonly name: string;
  readonly description: string;
  readonly required: boolean;
  readonly type?: string;
  readonly examples?: readonly unknown[];
  readonly nested?: readonly AgentFacadeParameterHelp[];
}

export interface AgentFacadeHelpResult {
  readonly kind: 'facade-help' | 'command-help';
  readonly facadeVersion: 1;
  readonly description: string;
  readonly usage: readonly string[];
  readonly operations?: readonly Readonly<Record<string, unknown>>[];
  readonly command?: AgentFacadeCommandHelp;
}

export interface AgentFacadeFailure {
  readonly version: 1;
  readonly operationId: string;
  readonly errorCode: string;
  readonly reasonCode: string;
  readonly message: string;
  readonly retryable: boolean;
  readonly recoveryHint: string;
  readonly validationErrors?: readonly AgentFacadeValidationIssue[];
  readonly documentation: AgentFacadeCommandHelp | null;
}

export interface AgentFacadeValidationIssue {
  readonly path: string;
  readonly keyword: string;
  readonly message: string;
}

export class AgentFacadeExpectedError extends Error {
  readonly facadeExpected = true;
  constructor(
    readonly errorCode: string,
    readonly reasonCode: string,
    message: string,
    readonly retryable: boolean,
    readonly recoveryHint: string,
  ) {
    super(message);
    this.name = 'AgentFacadeExpectedError';
  }
}

export function isAgentFacadeExpectedError(error: unknown): error is AgentFacadeExpectedError {
  return Boolean(error && typeof error === 'object' && (error as { facadeExpected?: unknown }).facadeExpected === true
    && typeof (error as { errorCode?: unknown }).errorCode === 'string'
    && typeof (error as { reasonCode?: unknown }).reasonCode === 'string'
    && typeof (error as { retryable?: unknown }).retryable === 'boolean'
    && typeof (error as { recoveryHint?: unknown }).recoveryHint === 'string');
}

export const facadeHelpRequestSchema: Record<string, unknown> = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Agent facade help request',
  description: 'Optional selected operation identifier. Omit command to describe the whole attempt-scoped facade.',
  type: 'object',
  additionalProperties: false,
  'x-negativeExamples': [{ name: 'unknown-property', data: { unexpected: true }, reason: 'additionalProperties is false.' }],
  properties: {
    command: {
      type: 'string',
      minLength: 1,
      maxLength: 200,
      description: 'Exact admitted operation ID for detailed command help; omit it for high-level facade help.',
      examples: ['sdlc.test-planner.propose@1'],
    },
  },
};

export const facadeFailureSchema: Record<string, unknown> = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Agent facade expected failure result',
  description: 'Bounded non-authoritative explanation of an expected facade-call failure with command documentation and recovery guidance.',
  type: 'object',
  additionalProperties: false,
  'x-negativeExamples': [{ name: 'missing-envelope', data: {}, reason: 'facadeFailure is required.' }],
  required: ['facadeFailure'],
  properties: {
    facadeFailure: {
      type: 'object',
      additionalProperties: false,
      required: ['version', 'operationId', 'errorCode', 'reasonCode', 'message', 'retryable', 'recoveryHint', 'documentation'],
      description: 'Expected failure details; it never grants authority or proves a successful domain operation.',
      properties: {
        version: { const: 1, description: 'Version of the bounded facade failure envelope.' },
        operationId: { type: 'string', minLength: 1, maxLength: 200, description: 'Operation whose facade call failed.' },
        errorCode: { type: 'string', minLength: 1, maxLength: 160, description: 'Stable bounded failure code suitable for deterministic handling.' },
        reasonCode: { type: 'string', minLength: 1, maxLength: 80, description: 'Stable category of the expected facade failure.' },
        message: { type: 'string', minLength: 1, maxLength: 2000, description: 'Self-contained safe explanation that includes bounded actionable validation details when available.' },
        retryable: { type: 'boolean', description: 'Whether another call may be attempted in the current active facade context.' },
        recoveryHint: { type: 'string', minLength: 1, maxLength: 300, description: 'Bounded next action or reason a different admitted operation may be preferable.' },
        validationErrors: { type: 'array', maxItems: 32, description: 'Bounded schema violations included so the agent can correct the request without consulting another surface.', items: { type: 'object', additionalProperties: false, required: ['path', 'keyword', 'message'], properties: { path: { type: 'string', minLength: 1, maxLength: 240, description: 'JSON instance path of the violation.' }, keyword: { type: 'string', minLength: 1, maxLength: 80, description: 'JSON Schema keyword that rejected the value.' }, message: { type: 'string', minLength: 1, maxLength: 500, description: 'Actionable bounded explanation, including allowed values or limits when applicable.' } } } },
        documentation: { anyOf: [{ ...commandHelpSchema(), type: 'object' }, { type: 'null', description: 'No operation documentation is disclosed when the requested operation is not selected.' }], description: 'Documentation for the failed selected operation, or null when disclosure is not permitted.' },
      },
    },
  },
};

export const facadeHelpResultSchema: Record<string, unknown> = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Agent facade help result',
  description: 'Attempt-scoped facade documentation listing only selected operations or detailing one selected operation.',
  type: 'object',
  additionalProperties: false,
  'x-negativeExamples': [{ name: 'invalid-kind', data: { kind: 'all-operations', facadeVersion: 1, description: 'x', usage: ['x'] }, reason: 'kind is a closed enum.' }],
  required: ['kind', 'facadeVersion', 'description', 'usage'],
  properties: {
    kind: { type: 'string', enum: ['facade-help', 'command-help'], description: 'Whether this response describes all selected operations or one selected command.' },
    facadeVersion: { const: 1, description: 'Version of the facade help response contract.' },
    description: { type: 'string', minLength: 1, maxLength: 2000, description: 'High-level purpose and authority boundary of the facade.' },
    usage: { type: 'array', minItems: 1, maxItems: 8, items: { type: 'string', minLength: 1, maxLength: 500, description: 'A bounded invocation instruction for the facade help operation.' }, description: 'Bounded instructions for requesting high-level or command-specific help.' },
    operations: { type: 'array', maxItems: 64, items: { type: 'object', additionalProperties: false, required: ['operationId', 'summary', 'relatedOperationIds'], properties: { operationId: { type: 'string', minLength: 1, maxLength: 200, description: 'Selected operation ID.' }, summary: { type: 'string', minLength: 1, maxLength: 2000, description: 'Selected operation summary.' }, relatedOperationIds: { type: 'array', maxItems: 8, items: { type: 'string', minLength: 1, maxLength: 200, description: 'Informational related selected operation ID.' }, description: 'Related operation hints that do not grant invocation authority.' } }, description: 'One selected operation summary.' }, description: 'High-level summaries of selected operations; omitted for detailed command help.' },
    command: { ...commandHelpSchema(), description: 'Detailed documentation for one selected operation; omitted for high-level help.' },
  },
};

export function createFacadeHelp(manifestTools: readonly WorkflowToolManifestEntry[], command?: string): AgentFacadeHelpResult {
  const tools = manifestTools.slice().sort((left, right) => left.operationId.localeCompare(right.operationId));
  if (command !== undefined) {
    const selected = tools.find((tool) => tool.operationId === command);
    if (!selected) throw new AgentFacadeExpectedError('AGENT_FACADE_COMMAND_NOT_SELECTED', 'COMMAND_NOT_SELECTED', 'The requested command is not selected for this attempt.', true, 'Call help() to list selected operations, then choose one of those exact operation IDs.');
    return Object.freeze({ kind: 'command-help', facadeVersion: 1, description: 'Detailed documentation for one selected operation. Related operation IDs are hints only and do not expand authorization.', usage: ['Use the exact request JSON shape shown by the command schema.', 'If this operation is unsuitable, choose one of the listed related operation IDs only if it is also selected.'], command: commandHelp(selected) });
  }
  return Object.freeze({ kind: 'facade-help', facadeVersion: 1, description: 'This attempt-scoped facade exposes only the selected bounded operations. It cannot grant authority, access storage, execute arbitrary commands, answer humans, or expose unselected operations.', usage: ['Call help() with an empty JSON object for this overview.', 'Call help(command) with one exact selected operation ID for detailed parameters and usage.'], operations: tools.map((tool) => Object.freeze({ operationId: tool.operationId, summary: documentation(tool).summary, relatedOperationIds: documentation(tool).relatedOperationIds.filter((id) => tools.some((candidate) => candidate.operationId === id)) })) });
}

export function createFacadeFailure(tool: WorkflowToolManifestEntry | undefined, operationId: string, errorCode: string, reasonCode: string, message: string, retryable: boolean, recoveryHint: string, validationErrors?: readonly SchemaValidationIssue[]): Readonly<{ facadeFailure: AgentFacadeFailure }> {
  const normalizedErrors = validationErrors?.slice(0, 32).map((error) => Object.freeze({ path: bound(error.path, 240), keyword: bound(error.keyword, 80), message: bound(error.message, 500) }));
  const diagnosticText = normalizedErrors?.length ? ` Correct every listed validation issue and retry: ${normalizedErrors.map((error, index) => `${index + 1}) ${error.path} [${error.keyword}] ${error.message}`).join(' ')}` : '';
  return Object.freeze({ facadeFailure: Object.freeze({ version: 1, operationId, errorCode: bound(errorCode, 160), reasonCode: bound(reasonCode, 80), message: bound(`${message}${diagnosticText}`, 2000), retryable, recoveryHint: bound(recoveryHint, 300), ...(normalizedErrors?.length ? { validationErrors: Object.freeze(normalizedErrors) } : {}), documentation: tool ? commandHelp(tool) : null }) });
}

export function commandHelp(tool: WorkflowToolManifestEntry): AgentFacadeCommandHelp {
  const docs = documentation(tool);
  const required = Array.isArray(tool.requestSchema?.required) ? tool.requestSchema.required.filter((item): item is string => typeof item === 'string') : [];
  return Object.freeze({ operationId: tool.operationId, summary: docs.summary, description: typeof tool.description === 'string' && tool.description.trim() ? tool.description : docs.summary, usages: docs.usages, whenToUse: docs.whenToUse, ...(docs.whenNotToUse ? { whenNotToUse: docs.whenNotToUse } : {}), parameters: parameterHelp(tool.requestSchema, '', required), result: { title: tool.resultSchemaTitle, description: typeof tool.resultSchema?.description === 'string' ? tool.resultSchema.description : 'The host validates the bounded result against the selected result schema.' }, relatedOperationIds: docs.relatedOperationIds });
}

function documentation(tool: WorkflowToolManifestEntry): { summary: string; usages: readonly string[]; whenToUse: string; whenNotToUse?: string; relatedOperationIds: readonly string[] } {
  return tool.documentation ?? { summary: tool.description || `Selected operation ${tool.operationId}.`, usages: [`Call ${tool.operationId} with JSON matching its request schema.`], whenToUse: `Use ${tool.operationId} only when its bounded description matches the current task.`, relatedOperationIds: [] };
}

function parameterHelp(schema: Readonly<Record<string, unknown>> | undefined, path = '', required: readonly string[] = []): readonly AgentFacadeParameterHelp[] {
  const properties = schema?.properties;
  if (!properties || typeof properties !== 'object' || Array.isArray(properties)) return [];
  return Object.entries(properties as Record<string, unknown>).map(([name, value]) => {
    const property = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
    const nested = parameterHelp(property, `${path}${name}.`, Array.isArray(property.required) ? property.required.filter((item): item is string => typeof item === 'string') : []);
    return Object.freeze({ name: `${path}${name}`, description: bound(typeof property.description === 'string' ? property.description : `Parameter ${name}.`, 1000), required: required.includes(name), ...(typeof property.type === 'string' ? { type: property.type } : {}), ...(Array.isArray(property.examples) ? { examples: Object.freeze(property.examples.slice(0, 3)) } : {}), ...(nested.length ? { nested } : {}) }) as unknown as AgentFacadeParameterHelp;
  });
}

function commandHelpSchema(): Record<string, unknown> {
  const parameter = { type: 'object', additionalProperties: false, required: ['name', 'description', 'required'], description: 'One documented request parameter.', properties: { name: { type: 'string', minLength: 1, maxLength: 200, description: 'Dotted request parameter path.' }, description: { type: 'string', minLength: 1, maxLength: 1000, description: 'Meaning and constraint of the parameter.' }, required: { type: 'boolean', description: 'Whether the parameter is required by the request schema.' }, type: { type: 'string', maxLength: 40, description: 'JSON Schema primitive type when declared.' }, examples: { type: 'array', maxItems: 3, description: 'Optional bounded examples for non-obvious values.', items: { description: 'One safe static example.' } }, nested: { type: 'array', maxItems: 128, description: 'Nested object parameters under this property.', items: { type: 'object', additionalProperties: false, description: 'Nested parameter documentation.', required: ['name', 'description', 'required'], properties: { name: { type: 'string', description: 'Nested parameter path.' }, description: { type: 'string', description: 'Nested parameter meaning.' }, required: { type: 'boolean', description: 'Whether the nested parameter is required.' } } } } } };
  return { type: 'object', additionalProperties: false, required: ['operationId', 'summary', 'description', 'usages', 'whenToUse', 'parameters', 'result', 'relatedOperationIds'], description: 'Detailed selected-operation documentation.', properties: { operationId: { type: 'string', minLength: 1, maxLength: 200, description: 'Exact selected operation ID.' }, summary: { type: 'string', minLength: 1, maxLength: 2000, description: 'Short operation summary.' }, description: { type: 'string', minLength: 1, maxLength: 2000, description: 'Command purpose and authority limits.' }, usages: { type: 'array', minItems: 1, maxItems: 8, description: 'Bounded operation usage instructions.', items: { type: 'string', minLength: 1, maxLength: 1000, description: 'One usage instruction.' } }, whenToUse: { type: 'string', minLength: 1, maxLength: 2000, description: 'Selection guidance for this operation.' }, whenNotToUse: { type: 'string', maxLength: 2000, description: 'Situations where another operation or human authority is required.' }, parameters: { type: 'array', maxItems: 128, description: 'Documented request parameters.', items: parameter }, result: { type: 'object', additionalProperties: false, required: ['title', 'description'], description: 'Selected result contract summary.', properties: { title: { type: 'string', minLength: 1, maxLength: 200, description: 'Result schema title.' }, description: { type: 'string', minLength: 1, maxLength: 2000, description: 'Result meaning and authority boundary.' } } }, relatedOperationIds: { type: 'array', maxItems: 8, description: 'Informational alternatives or prerequisites; these do not expand selected authority.', items: { type: 'string', minLength: 1, maxLength: 200, description: 'Related operation ID.' } } } };
}

function bound(value: string, max: number): string { return value.replace(/(?:password|secret|token|api[_-]?key|credential|authorization)\s*[=:]\s*\S+/gi, '[REDACTED]').slice(0, max); }