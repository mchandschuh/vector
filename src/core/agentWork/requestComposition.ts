import { createHash } from 'node:crypto';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import type { LlmRequest, ReferenceFile } from 'llm';
import type { WorkflowAgentRuntimeConfiguration, WorkflowTarget } from '../workflow/contracts.js';
import type { AdmittedAgentWorkDefinition, AgentWorkPromptContext, AgentWorkReferenceFileDeclaration } from './contracts.js';
import { AgentWorkPromptPlanner } from './contextPlanner.js';
import { SchemaValidator } from '../schemas/SchemaValidator.js';

const DIGEST = /^sha256:[0-9a-f]{64}$/;
const MIME_TYPE = /^[a-z][a-z0-9!#$&^_.+-]*\/[a-z0-9!#$&^_.+-]+$/u;
const FORBIDDEN_NAME = /^(?:\.env(?:\..*)?|credentials|secrets)$/iu;
const UTF8_TYPES = new Set([
  'application/javascript', 'application/json', 'application/ld+json', 'application/rtf',
  'application/xml', 'application/yaml', 'application/x-yaml', 'text/css', 'text/csv',
  'text/html', 'text/javascript', 'text/markdown', 'text/plain', 'text/xml',
]);

export interface AgentWorkCompletionProvenance {
  readonly definitionId: string;
  readonly definitionVersion: string;
  readonly descriptorDigest: `sha256:${string}`;
  readonly moduleRelease: {
    readonly moduleId: string;
    readonly moduleVersion: string;
    readonly sourceIntegrity: `sha256:${string}`;
  };
  readonly profile: {
    readonly profileId: string;
    readonly declarationVersion: number;
    readonly roleId: string;
    readonly provider: string;
    readonly model: string;
  };
  readonly targetVersionDigest: `sha256:${string}`;
  readonly inputDigest: `sha256:${string}`;
  readonly selectionWatermark: string;
  readonly fileDigests: readonly `sha256:${string}`[];
}

export interface AgentWorkComposedProviderRequest {
  readonly sessionId: string;
  readonly attemptId: string;
  readonly definitionId: string;
  readonly definitionVersion: string;
  readonly descriptorDigest: `sha256:${string}`;
  readonly target: WorkflowTarget['target'];
  readonly inputDigest: `sha256:${string}`;
  readonly outputSchemaDigest: `sha256:${string}`;
  readonly requestDigest: `sha256:${string}`;
  readonly provenance: AgentWorkCompletionProvenance;
  readonly configurationRoot: string;
  readonly llm: LlmRequest;
}

export interface ComposeAgentWorkProviderRequestInput {
  readonly admitted: AdmittedAgentWorkDefinition;
  readonly context: AgentWorkPromptContext;
  readonly sessionId: string;
  readonly attemptId: string;
  readonly runtime: WorkflowAgentRuntimeConfiguration;
  /** Canonical root of the verified module release; never comes from the descriptor. */
  readonly approvedReadOnlyRoot: string;
}

export class AgentWorkRequestCompositionError extends Error {
  readonly code = 'AGENT_WORK_REQUEST_COMPOSITION_INVALID';
  constructor(readonly reasonCode: string, message = reasonCode) {
    super(message);
    this.name = 'AgentWorkRequestCompositionError';
  }
}

/** Composes one transient, lease-bound public LLM request from an admitted definition. */
export class AgentWorkProviderRequestComposer {
  constructor(private readonly schemas = new SchemaValidator()) {}

  async compose(input: ComposeAgentWorkProviderRequestInput): Promise<AgentWorkComposedProviderRequest> {
    const { admitted, context, runtime } = input;
    const descriptor = admitted.descriptor;
    validateIdentity(input);
    if (descriptor.completion === undefined) throw invalid('AGENT_WORK_STRUCTURED_COMPLETION_UNDECLARED');
    const systemPrompt = admitted.components.get(descriptor.prompts.systemPromptComponentId);
    const prompt = admitted.components.get(descriptor.prompts.promptComponentId);
    if (typeof systemPrompt !== 'function' || typeof prompt !== 'function') throw invalid('AGENT_WORK_PROMPT_COMPONENT_UNAVAILABLE');

    const plan = await new AgentWorkPromptPlanner(descriptor.bounds.maxRenderedPromptBytes).plan(
      context,
      systemPrompt as (value: Readonly<AgentWorkPromptContext>) => Promise<string>,
      prompt as (value: Readonly<AgentWorkPromptContext>) => Promise<string>,
    );
    if (byteLength(plan.systemPrompt) + byteLength(plan.prompt) > descriptor.bounds.maxRenderedPromptBytes) throw invalid('AGENT_WORK_PROMPT_OUTPUT_TOO_LARGE');

    const taskSchema = descriptor.completion.taskSchema;
    if (taskSchema) {
      let taskValue: unknown;
      try { taskValue = JSON.parse(plan.prompt); } catch { throw invalid('AGENT_WORK_TASK_SCHEMA_VALIDATION_FAILED'); }
      if (!this.schemas.validate(taskSchema, taskValue).valid) throw invalid('AGENT_WORK_TASK_SCHEMA_VALIDATION_FAILED');
    }
    try { this.schemas.assertCompilable(descriptor.output.resultSchema); } catch { throw invalid('AGENT_WORK_OUTPUT_SCHEMA_INVALID'); }

    const root = await approvedRoot(input.approvedReadOnlyRoot);
    const files = await resolveReferenceFiles(descriptor.completion.referenceFiles, root, descriptor.completion.maxFileBytes, descriptor.completion.maxTotalFileBytes);
    const outputSchema = canonicalJson(descriptor.output.resultSchema);
    const model = runtime.agentSettings.modelChain[0];
    if (!model?.provider?.trim() || !model.model?.trim()) throw invalid('AGENT_WORK_PROFILE_MODEL_INVALID');
    const provenance: AgentWorkCompletionProvenance = Object.freeze({
      definitionId: descriptor.definitionId,
      definitionVersion: descriptor.definitionVersion,
      descriptorDigest: descriptor.descriptorDigest,
      moduleRelease: Object.freeze({ ...descriptor.moduleRelease }),
      profile: Object.freeze({ profileId: runtime.profileId, declarationVersion: runtime.declarationVersion, roleId: runtime.roleId, provider: model.provider, model: model.model }),
      targetVersionDigest: context.target.versionDigest,
      inputDigest: context.inputDigest,
      selectionWatermark: `agent-work-journal:${context.target.target.namespace}:${context.selectionSequence}`,
      fileDigests: Object.freeze(files.map((file) => file.digest)),
    });
    const llm: LlmRequest = Object.freeze({
      schema: 'https://schemas.handschuh.dev/llm/request/v1',
      provider: model.provider,
      model: model.model,
      task: plan.prompt,
      systemPrompt: plan.systemPrompt,
      ...(taskSchema ? { taskSchema: canonicalJson(taskSchema) } : {}),
      files: Object.freeze(files.map(({ digest: _digest, ...file }) => Object.freeze(file))),
      outputSchema,
      ...(runtime.apiKey ? { credentials: Object.freeze({ apiKey: runtime.apiKey }) } : {}),
    });
    const requestDigest = digest({
      sessionId: input.sessionId,
      attemptId: input.attemptId,
      target: context.target,
      provenance,
      taskDigest: digestText(plan.prompt),
      systemPromptDigest: digestText(plan.systemPrompt),
      taskSchema,
      outputSchema,
    });
    return Object.freeze({
      sessionId: input.sessionId,
      attemptId: input.attemptId,
      definitionId: descriptor.definitionId,
      definitionVersion: descriptor.definitionVersion,
      descriptorDigest: descriptor.descriptorDigest,
      target: context.target.target,
      inputDigest: context.inputDigest,
      outputSchemaDigest: digest(descriptor.output.resultSchema),
      requestDigest,
      provenance,
      configurationRoot: root,
      llm,
    });
  }
}

interface ResolvedReferenceFile extends ReferenceFile { readonly digest: `sha256:${string}`; }

async function resolveReferenceFiles(declarations: readonly AgentWorkReferenceFileDeclaration[], root: string, maxFileBytes: number, maxTotalFileBytes: number): Promise<readonly ResolvedReferenceFile[]> {
  let total = 0;
  const result: ResolvedReferenceFile[] = [];
  for (const declaration of declarations) {
    validateFileDeclaration(declaration);
    const candidate = resolve(root, declaration.path);
    const canonical = await safeFilePath(candidate, root);
    let bytes: Buffer;
    try { bytes = await readFile(canonical); } catch { throw invalid('AGENT_WORK_REFERENCE_FILE_UNREADABLE'); }
    if (bytes.byteLength > maxFileBytes || total + bytes.byteLength > maxTotalFileBytes) throw invalid('AGENT_WORK_REFERENCE_FILE_TOO_LARGE');
    if (declaration.type.startsWith('image/') && !imageSignatureMatches(declaration.type, bytes)) throw invalid('AGENT_WORK_REFERENCE_FILE_MIME_MISMATCH');
    const encoding = declaration.encoding ?? (declaration.type.startsWith('text/') || UTF8_TYPES.has(declaration.type) ? 'utf8' : 'base64');
    if (declaration.type.startsWith('image/') && encoding !== 'base64') throw invalid('AGENT_WORK_REFERENCE_FILE_ENCODING_INVALID');
    total += bytes.byteLength;
    result.push(Object.freeze({ ...declaration, encoding, digest: digestBytes(bytes) }));
  }
  return Object.freeze(result);
}

async function approvedRoot(value: string): Promise<string> {
  if (!value || !isAbsolute(value)) throw invalid('AGENT_WORK_APPROVED_ROOT_INVALID');
  try { return await realpath(value); } catch { throw invalid('AGENT_WORK_APPROVED_ROOT_INVALID'); }
}

async function safeFilePath(candidate: string, root: string): Promise<string> {
  let current = root;
  const relativeCandidate = relative(root, candidate);
  if (!relativeCandidate || relativeCandidate.startsWith('..') || isAbsolute(relativeCandidate)) throw invalid('AGENT_WORK_REFERENCE_FILE_OUTSIDE_ROOT');
  for (const segment of relativeCandidate.split(sep).filter(Boolean)) {
    current = resolve(current, segment);
    try { if ((await lstat(current)).isSymbolicLink()) throw invalid('AGENT_WORK_REFERENCE_FILE_SYMLINK'); } catch (error) {
      if (error instanceof AgentWorkRequestCompositionError) throw error;
      throw invalid('AGENT_WORK_REFERENCE_FILE_UNAVAILABLE');
    }
  }
  let info;
  try { info = await lstat(candidate); } catch { throw invalid('AGENT_WORK_REFERENCE_FILE_UNAVAILABLE'); }
  if (!info.isFile()) throw invalid('AGENT_WORK_REFERENCE_FILE_NOT_REGULAR');
  const canonical = await realpath(candidate).catch(() => { throw invalid('AGENT_WORK_REFERENCE_FILE_UNAVAILABLE'); });
  const relativeCanonical = relative(root, canonical);
  if (!relativeCanonical || relativeCanonical.startsWith('..') || isAbsolute(relativeCanonical)) throw invalid('AGENT_WORK_REFERENCE_FILE_OUTSIDE_ROOT');
  return canonical;
}

function validateFileDeclaration(file: AgentWorkReferenceFileDeclaration): void {
  if (!file.name.trim() || !file.purpose.trim() || !MIME_TYPE.test(file.type) || file.path.includes('\\') || file.path.startsWith('/') || file.path.split('/').some((part) => part === '..' || FORBIDDEN_NAME.test(part))) throw invalid('AGENT_WORK_REFERENCE_FILE_DECLARATION_INVALID');
}
function imageSignatureMatches(type: string, bytes: Uint8Array): boolean {
  if (type === 'image/png') return bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((value, index) => bytes[index] === value);
  if (type === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === 'image/gif') return bytes.length >= 6 && /^(?:GIF87a|GIF89a)$/u.test(new TextDecoder().decode(bytes.subarray(0, 6)));
  if (type === 'image/webp') return bytes.length >= 12 && new TextDecoder().decode(bytes.subarray(0, 4)) === 'RIFF' && new TextDecoder().decode(bytes.subarray(8, 12)) === 'WEBP';
  return true;
}
function validateIdentity(input: ComposeAgentWorkProviderRequestInput): void {
  const descriptor = input.admitted.descriptor;
  if (!input.sessionId.trim() || !input.attemptId.trim() || !DIGEST.test(descriptor.descriptorDigest) || !DIGEST.test(input.context.inputDigest) || !DIGEST.test(input.context.target.versionDigest) || input.context.definition.descriptorDigest !== descriptor.descriptorDigest || input.context.definition.definitionId !== descriptor.definitionId || input.context.definition.definitionVersion !== descriptor.definitionVersion || input.context.target.providerId !== descriptor.workflow.providerId || input.context.target.providerVersion !== descriptor.workflow.providerVersion) throw invalid('AGENT_WORK_REQUEST_IDENTITY_INVALID');
  if (input.runtime.profileId !== descriptor.profile.profileId || input.runtime.declarationVersion !== descriptor.profile.declarationVersion || !input.runtime.roleId.trim()) throw invalid('AGENT_WORK_PROFILE_IDENTITY_INVALID');
}
function invalid(reasonCode: string): AgentWorkRequestCompositionError { return new AgentWorkRequestCompositionError(reasonCode); }
function byteLength(value: string): number { return new TextEncoder().encode(value).byteLength; }
function digestBytes(value: Uint8Array): `sha256:${string}` { return `sha256:${createHash('sha256').update(value).digest('hex')}`; }
function digestText(value: string): `sha256:${string}` { return digestBytes(new TextEncoder().encode(value)); }
function digest(value: unknown): `sha256:${string}` { return digestText(canonicalJson(value)); }
function canonicalJson(value: unknown): string { if (value === null || typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number') return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; if (typeof value === 'object') return `{${Object.entries(value as Record<string, unknown>).filter(([, child]) => child !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`; throw invalid('AGENT_WORK_REQUEST_VALUE_INVALID'); }