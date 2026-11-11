import type { AgentWorkContextComponentRequest, AgentWorkDefinitionDescriptor, AgentWorkPromptContext, AgentWorkSemanticContextResult, AgentWorkSystemPromptFactory, AgentWorkPromptFactory } from './contracts.js';
import type { WorkflowContextBundle, WorkflowContextCompilationStatus, WorkflowLeaseCapability, WorkflowTarget, WorkflowTargetRecordReader } from '../workflow/contracts.js';
import type { WorkflowContextService } from '../workflow/WorkflowContextService.js';
import type { CompileWorkflowContextReceipt } from '../workflow/contracts.js';

export interface AgentWorkPreparedContext {
  readonly workflow: CompileWorkflowContextReceipt;
  readonly prompt: AgentWorkPromptContext;
}

export interface AgentWorkContextAdapterRequest {
  readonly definition: AgentWorkDefinitionDescriptor;
  readonly target: WorkflowTarget;
  readonly capability: WorkflowLeaseCapability;
  readonly context: (request: AgentWorkContextComponentRequest) => Promise<AgentWorkSemanticContextResult> | AgentWorkSemanticContextResult;
}

export class AgentWorkContextError extends Error {
  readonly code = 'AGENT_WORK_CONTEXT_INVALID';
  constructor(readonly reasonCode: string, message = reasonCode) { super(message); this.name = 'AgentWorkContextError'; }
}

export class AgentWorkContextAdapter {
  constructor(private readonly workflow: Pick<WorkflowContextService, 'compile'>, private readonly records: WorkflowTargetRecordReader) {}

  async compile(request: AgentWorkContextAdapterRequest): Promise<AgentWorkPreparedContext | { readonly workflow: CompileWorkflowContextReceipt; readonly status: Exclude<WorkflowContextCompilationStatus, 'compiled'>; readonly reasonCode?: string }> {
    validateDefinitionTarget(request.definition, request.target);
    const workflow = await this.workflow.compile({ capability: request.capability });
    if (workflow.status !== 'compiled') return Object.freeze({ workflow, status: workflow.status });
    if (!workflow.bundle) return Object.freeze({ workflow, status: 'unverifiable' as const, reasonCode: 'WORKFLOW_CONTEXT_BUNDLE_MISSING' });
    validateWorkflowBundle(workflow.bundle, request.definition, request.target);
    const semantic = await request.context({ definition: request.definition, target: request.target, records: this.records, workflow: workflow.bundle });
    if (semantic.status !== 'ready') return Object.freeze({ workflow, status: semantic.status, reasonCode: semantic.reasonCode });
    validateSemanticContext(semantic, workflow.bundle, request.target);
    const prompt = deepFreeze({
      definition: Object.freeze({
        definitionId: request.definition.definitionId,
        definitionVersion: request.definition.definitionVersion,
        descriptorDigest: request.definition.descriptorDigest,
      }),
      target: deepFreeze(request.target),
      inputRefs: deepFreeze(semantic.inputRefs.map((ref) => ({ ...ref }))),
      inputDigest: semantic.inputDigest,
      selectionSequence: semantic.selectionSequence,
      facts: deepFreeze(semantic.facts),
    });
    return Object.freeze({ workflow, prompt });
  }
}

export interface AgentWorkPromptPlan {
  readonly context: AgentWorkPromptContext;
  readonly systemPrompt: string;
  readonly prompt: string;
}

export class AgentWorkPromptPlanner {
  constructor(private readonly maxPromptBytes = 32_000) {}

  async plan(context: AgentWorkPromptContext, systemPrompt: AgentWorkSystemPromptFactory, prompt: AgentWorkPromptFactory): Promise<AgentWorkPromptPlan> {
    if (!Number.isInteger(this.maxPromptBytes) || this.maxPromptBytes < 1) throw new AgentWorkContextError('AGENT_WORK_PROMPT_BOUND_INVALID');
    const boundedContext = deepFreeze(context);
    const [system, task] = await Promise.all([systemPrompt(boundedContext), prompt(boundedContext)]);
    if (typeof system !== 'string' || typeof task !== 'string' || byteLength(system) > this.maxPromptBytes || byteLength(task) > this.maxPromptBytes) throw new AgentWorkContextError('AGENT_WORK_PROMPT_OUTPUT_TOO_LARGE');
    return Object.freeze({ context: boundedContext, systemPrompt: system, prompt: task });
  }
}

function validateDefinitionTarget(definition: AgentWorkDefinitionDescriptor, target: WorkflowTarget): void {
  if (definition.workflow.providerId !== target.providerId || definition.workflow.providerVersion !== target.providerVersion) throw new AgentWorkContextError('AGENT_WORK_PROVIDER_IDENTITY_MISMATCH');
  if (!definition.definitionId.trim() || !definition.definitionVersion.trim() || !/^sha256:[0-9a-f]{64}$/.test(definition.descriptorDigest)) throw new AgentWorkContextError('AGENT_WORK_DEFINITION_IDENTITY_INVALID');
}
function validateWorkflowBundle(bundle: WorkflowContextBundle, definition: AgentWorkDefinitionDescriptor, target: WorkflowTarget): void {
  if (!sameTarget(bundle.target, target)) throw new AgentWorkContextError('AGENT_WORK_CONTEXT_TARGET_IDENTITY_MISMATCH');
  if (!bundle.compiler.id.trim() || !bundle.compiler.version.trim() || !bundle.selectionWatermark.startsWith(`agent-work-journal:${target.target.namespace}:`)) throw new AgentWorkContextError('AGENT_WORK_CONTEXT_PROVENANCE_INVALID');
  if (!bundle.inputDigest.match(/^sha256:[0-9a-f]{64}$/) || bundle.target.providerId !== definition.workflow.providerId || bundle.target.providerVersion !== definition.workflow.providerVersion) throw new AgentWorkContextError('AGENT_WORK_CONTEXT_PROVENANCE_INVALID');
}
function validateSemanticContext(semantic: Extract<AgentWorkSemanticContextResult, { status: 'ready' }>, bundle: WorkflowContextBundle, target: WorkflowTarget): void {
  if (typeof semantic.selectionSequence !== 'bigint' || semantic.selectionSequence < 0n || semantic.inputRefs.length > 1000 || !/^sha256:[0-9a-f]{64}$/.test(semantic.inputDigest)) throw new AgentWorkContextError('AGENT_WORK_SEMANTIC_CONTEXT_INVALID');
  const expectedWatermark = `agent-work-journal:${target.target.namespace}:${semantic.selectionSequence}`;
  if (bundle.selectionWatermark !== expectedWatermark) throw new AgentWorkContextError('AGENT_WORK_SELECTION_WATERMARK_MISMATCH');
}
function sameRef(left: { namespace: string; logicalId: string; recordId: string; version: number }, right: { namespace: string; logicalId: string; recordId: string; version: number }): boolean { return left.namespace === right.namespace && left.logicalId === right.logicalId && left.recordId === right.recordId && left.version === right.version; }
function sameTarget(left: WorkflowTarget, right: WorkflowTarget): boolean { return left.providerId === right.providerId && left.providerVersion === right.providerVersion && left.versionDigest === right.versionDigest && left.repositoryScope.branch === right.repositoryScope.branch && sameRef(left.target, right.target) && sameRef(left.repositoryScope.repository, right.repositoryScope.repository); }
function byteLength(value: string): number { return new TextEncoder().encode(value).byteLength; }
function deepFreeze<T>(value: T): T { if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.freeze(value); for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child); } return value; }