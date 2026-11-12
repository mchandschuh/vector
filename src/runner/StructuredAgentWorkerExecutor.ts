import { createHash } from 'node:crypto';
import type { ILlmProvider } from 'llm';
import type { WorkflowAgentRuntimeConfiguration, WorkflowLeaseCapability } from '../core/workflow/contracts.js';
import type { WorkflowAttemptManifest } from '../core/workflow/WorkflowAttemptManifestService.js';
import type { AgentWorkComposedProviderRequest } from '../core/agentWork/requestComposition.js';
import { AgentLlmProviderAdapter } from './AgentLlmProviderAdapter.js';
import type { AgentSessionFinalOutput } from '../core/agentWork/finalOutput.js';
import { AgentWorkFinalOutputNormalizer } from '../core/agentWork/finalOutput.js';
import type {
  AgentWorkFinalOutputService,
  AgentWorkMaterializationFacade,
  AgentWorkMaterializationReceipt,
  AgentWorkMaterializer,
  AgentWorkOutputValidator,
  AgentWorkQuestionRoute,
  AgentWorkQuestionRouter,
} from '../core/agentWork/materialization.js';
import type { AgentWorkDefinitionDescriptor, AgentWorkPromptContext } from '../core/agentWork/contracts.js';
import type { QualifiedRecordVersionRef } from '../core/relationships/references.js';

export interface StructuredAgentWorkExecutionInput {
  readonly definition: AgentWorkDefinitionDescriptor;
  readonly context: AgentWorkPromptContext;
  readonly request: AgentWorkComposedProviderRequest;
  readonly validator: AgentWorkOutputValidator;
  readonly materializer: AgentWorkMaterializer;
  readonly mutations: AgentWorkMaterializationFacade;
  readonly outputService: AgentWorkFinalOutputService;
  readonly materializerId?: string;
  readonly questionRoute?: AgentWorkQuestionRoute;
  readonly questionRouter?: AgentWorkQuestionRouter;
  readonly question?: AgentWorkMaterializationRequestQuestion;
}

export interface AgentWorkMaterializationRequestQuestion {
  readonly condition: import('../core/workflow/contracts.js').WorkflowConditionReference;
  readonly reasonCode: string;
  readonly correlationId: string;
}

export interface StructuredAgentWorkExecutionResolver {
  resolve(
    manifest: WorkflowAttemptManifest,
    runtime: WorkflowAgentRuntimeConfiguration,
    capability: WorkflowLeaseCapability,
  ): Promise<StructuredAgentWorkExecutionInput>;
}

export interface StructuredAgentWorkerControl {
  heartbeat(request: {
    readonly capability: WorkflowLeaseCapability;
    readonly sourceIdempotencyKey: string;
    readonly leaseDurationMs: number;
  }): Promise<WorkflowLeaseCapability>;
}

export type StructuredAgentWorkerOutcomeStatus = 'completed' | 'failed' | 'waiting' | 'executed-not-recorded' | 'lease-lost';

export interface StructuredAgentWorkerOutcome {
  readonly status: StructuredAgentWorkerOutcomeStatus;
  readonly capability: WorkflowLeaseCapability;
  readonly reasonCode?: string;
  readonly materialization?: AgentWorkMaterializationReceipt;
  readonly output?: AgentSessionFinalOutput;
}

export interface StructuredAgentWorkerExecutorOptions {
  readonly provider: ILlmProvider;
  readonly resolver: StructuredAgentWorkExecutionResolver;
  readonly control: StructuredAgentWorkerControl;
  readonly normalizer?: AgentWorkFinalOutputNormalizer;
  readonly now?: () => number;
  readonly setTimer?: typeof setInterval;
  readonly clearTimer?: typeof clearInterval;
  readonly timeout?: <T>(promise: Promise<T>, timeoutMs: number, reasonCode: string) => Promise<T>;
}

/** Executes exactly one provider completion and keeps the lease fenced through materialization. */
export class StructuredAgentWorkerExecutor {
  private readonly provider: ILlmProvider;
  private readonly resolver: StructuredAgentWorkExecutionResolver;
  private readonly control: StructuredAgentWorkerControl;
  private readonly normalizer: AgentWorkFinalOutputNormalizer;
  private readonly now: () => number;
  private readonly setTimer: typeof setInterval;
  private readonly clearTimer: typeof clearInterval;
  private readonly timeout: NonNullable<StructuredAgentWorkerExecutorOptions['timeout']>;

  constructor(options: StructuredAgentWorkerExecutorOptions) {
    this.provider = options.provider;
    this.resolver = options.resolver;
    this.control = options.control;
    this.normalizer = options.normalizer ?? new AgentWorkFinalOutputNormalizer();
    this.now = options.now ?? Date.now;
    this.setTimer = options.setTimer ?? setInterval;
    this.clearTimer = options.clearTimer ?? clearInterval;
    this.timeout = options.timeout ?? timeoutPromise;
  }

  async run(
    manifest: WorkflowAttemptManifest,
    runtime: WorkflowAgentRuntimeConfiguration,
    capability: WorkflowLeaseCapability,
    heartbeatMs: number,
    sessionTimeoutMs: number,
  ): Promise<StructuredAgentWorkerOutcome> {
    let currentCapability = capability;
    let heartbeatFailure: unknown;
    let heartbeatReject: ((reason: unknown) => void) | undefined;
    const heartbeatFailed = new Promise<never>((_, reject) => { heartbeatReject = reject; });
    const heartbeat = async (): Promise<void> => {
      try {
        currentCapability = await this.control.heartbeat({
          capability: currentCapability,
          sourceIdempotencyKey: `heartbeat:structured:${manifest.attemptId}`,
          leaseDurationMs: Math.max(heartbeatMs * 3, 10_000),
        });
      } catch (error) {
        heartbeatFailure = error;
        heartbeatReject?.(error);
        throw error;
      }
    };

    if (new Date(manifest.expiresAt).getTime() <= this.now()) return outcome('lease-lost', currentCapability, 'WORKFLOW_LEASE_NOT_ACTIVE');
    try {
      await heartbeat();
      const timer = this.setTimer(() => { void heartbeat(); }, Math.max(1000, heartbeatMs));
      try {
        const plan = await this.resolver.resolve(manifest, runtime, currentCapability);
        validatePlan(plan, manifest, runtime, currentCapability);
        const adapter = new AgentLlmProviderAdapter(this.provider);
        const raw = await this.raceWithHeartbeat(
          this.timeout(
            adapter.complete({
              sessionId: plan.request.sessionId,
              attemptId: plan.request.attemptId,
              definitionId: plan.request.definitionId,
              definitionVersion: plan.request.definitionVersion,
              descriptorDigest: plan.request.descriptorDigest,
              target: plan.request.target,
              inputDigest: plan.request.inputDigest,
              outputSchemaDigest: plan.request.outputSchemaDigest,
              configurationRoot: plan.request.configurationRoot,
              llm: plan.request.llm,
            }),
            sessionTimeoutMs,
            'AGENT_WORK_PROVIDER_TIMEOUT',
          ),
          heartbeatFailed,
        );
        if (heartbeatFailure) return outcome('lease-lost', currentCapability, 'WORKFLOW_LEASE_HEARTBEAT_FAILED');

        const output = this.normalizer.normalize({
          raw,
          definition: plan.definition,
          target: { target: plan.context.target.target, versionDigest: plan.context.target.versionDigest },
          inputRefs: plan.context.inputRefs,
          inputDigest: plan.context.inputDigest,
          selectedModel: { provider: plan.request.provenance.profile.provider, model: plan.request.provenance.profile.model },
        });
        if (output.transportStatus !== 'completed') return outcome('failed', currentCapability, `AGENT_WORK_OUTPUT_${output.transportStatus.toUpperCase()}`, output);

        let materializationCapability = currentCapability;
        const materialization = await this.raceWithHeartbeat(
          this.timeout(
            plan.outputService.process({
              definition: plan.definition,
              target: plan.context.target.target,
              output,
              sourceIdempotencyKey: `agent-work:${manifest.attemptId}`,
              mutations: this.fencedMutations(plan.mutations, heartbeat),
              validator: plan.validator,
              materializer: plan.materializer,
              ...(plan.materializerId ? { materializerId: plan.materializerId } : {}),
              ...(plan.questionRoute ? { questionRoute: plan.questionRoute } : {}),
              ...(plan.questionRouter ? { questionRouter: plan.questionRouter } : {}),
              ...(plan.question ? { question: plan.question } : {}),
              capability: materializationCapability,
              getCapability: () => materializationCapability,
              assertLease: async () => {
                await heartbeat();
                materializationCapability = currentCapability;
              },
            }),
            sessionTimeoutMs,
            'AGENT_WORK_MATERIALIZATION_TIMEOUT',
          ),
          heartbeatFailed,
        );
        if (heartbeatFailure) return outcome('lease-lost', currentCapability, 'WORKFLOW_LEASE_HEARTBEAT_FAILED', output);
        await heartbeat();
        if (materialization.status === 'question-routed') return { status: 'waiting', capability: currentCapability, materialization, output };
        if (materialization.status === 'materialized' || materialization.status === 'unchanged') return { status: 'completed', capability: currentCapability, materialization, output };
        return { status: 'failed', capability: currentCapability, reasonCode: materialization.reasonCode ?? 'AGENT_WORK_MATERIALIZATION_REJECTED', materialization, output };
      } catch (error) {
        if (heartbeatFailure || isLeaseError(error)) return outcome('lease-lost', currentCapability, 'WORKFLOW_LEASE_NOT_ACTIVE');
        if (isMaterializationExecutionError(error)) return outcome('executed-not-recorded', currentCapability, 'AGENT_WORK_MATERIALIZATION_EXECUTION_UNKNOWN');
        return outcome('failed', currentCapability, safeReason(error));
      } finally {
        this.clearTimer(timer);
      }
    } catch (error) {
      if (heartbeatFailure || isLeaseError(error)) return outcome('lease-lost', currentCapability, 'WORKFLOW_LEASE_NOT_ACTIVE');
      return outcome('failed', currentCapability, safeReason(error));
    }
  }

  private async raceWithHeartbeat<T>(operation: Promise<T>, heartbeatFailed: Promise<never>): Promise<T> {
    return Promise.race([operation, heartbeatFailed]);
  }

  private fencedMutations(mutations: AgentWorkMaterializationFacade, heartbeat: () => Promise<void>): AgentWorkMaterializationFacade {
    return {
      execute: async (plan) => {
        await heartbeat();
        return mutations.execute(plan);
      },
    };
  }
}

function validatePlan(plan: StructuredAgentWorkExecutionInput, manifest: WorkflowAttemptManifest, runtime: WorkflowAgentRuntimeConfiguration, capability: WorkflowLeaseCapability): void {
  const target = manifest.target;
  const request = plan.request;
  if (request.attemptId !== manifest.attemptId || capability.attemptId !== manifest.attemptId) throw new Error('AGENT_WORK_ATTEMPT_IDENTITY_MISMATCH');
  if (!sameRef(request.target, target.target) || request.provenance.targetVersionDigest !== target.versionDigest || request.provenance.inputDigest !== plan.context.inputDigest) throw new Error('AGENT_WORK_TARGET_OR_CONTEXT_IDENTITY_MISMATCH');
  if (request.definitionId !== plan.definition.definitionId || request.definitionVersion !== plan.definition.definitionVersion || request.descriptorDigest !== plan.definition.descriptorDigest || request.provenance.definitionId !== plan.definition.definitionId || request.provenance.definitionVersion !== plan.definition.definitionVersion || request.provenance.descriptorDigest !== plan.definition.descriptorDigest || plan.context.definition.definitionId !== plan.definition.definitionId || plan.context.definition.definitionVersion !== plan.definition.definitionVersion || plan.context.definition.descriptorDigest !== plan.definition.descriptorDigest) throw new Error('AGENT_WORK_DEFINITION_IDENTITY_MISMATCH');
  if (plan.definition.workflow.providerId !== target.providerId || plan.definition.workflow.providerVersion !== target.providerVersion) throw new Error('AGENT_WORK_PROVIDER_IDENTITY_MISMATCH');
  if (request.outputSchemaDigest !== digest(plan.definition.output.resultSchema) || request.provenance.profile.profileId !== runtime.profileId || request.provenance.profile.declarationVersion !== runtime.declarationVersion || request.provenance.profile.roleId !== runtime.roleId) throw new Error('AGENT_WORK_PROFILE_OR_SCHEMA_IDENTITY_MISMATCH');
  if (request.provenance.moduleRelease.moduleId !== plan.definition.moduleRelease.moduleId || request.provenance.moduleRelease.moduleVersion !== plan.definition.moduleRelease.moduleVersion || request.provenance.moduleRelease.sourceIntegrity !== plan.definition.moduleRelease.sourceIntegrity) throw new Error('AGENT_WORK_MODULE_RELEASE_IDENTITY_MISMATCH');
}

function sameRef(left: QualifiedRecordVersionRef, right: QualifiedRecordVersionRef): boolean { return left.namespace === right.namespace && left.logicalId === right.logicalId && left.recordId === right.recordId && left.version === right.version; }
function digest(value: unknown): `sha256:${string}` { return `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`; }
function canonical(value: unknown): string { if (value === null || typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number') return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; if (typeof value === 'object') return `{${Object.entries(value as Record<string, unknown>).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`; return JSON.stringify(String(value)); }
function outcome(status: StructuredAgentWorkerOutcomeStatus, capability: WorkflowLeaseCapability, reasonCode: string, output?: AgentSessionFinalOutput): StructuredAgentWorkerOutcome { return { status, capability, reasonCode, ...(output ? { output } : {}) }; }
function isLeaseError(error: unknown): boolean { const code = error instanceof Error ? error.message : String(error); return /LEASE|STALE|EXPIRED|HEARTBEAT/i.test(code); }
function isMaterializationExecutionError(error: unknown): boolean { const code = error instanceof Error ? error.message : String(error); return /MATERIALIZ|MUTATION|TRANSACTION/i.test(code); }
function safeReason(error: unknown): string { const message = error instanceof Error ? error.message : String(error); return message.replace(/(?:password|secret|token|api[_-]?key|authorization|prompt|context)\s*[:=]\s*\S+/gi, '[REDACTED]').slice(0, 160); }
async function timeoutPromise<T>(promise: Promise<T>, timeoutMs: number, reasonCode: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([promise, new Promise<T>((_, reject) => { timer = setTimeout(() => reject(new Error(reasonCode)), timeoutMs); })]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
