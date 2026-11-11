import type { ModuleRegistry } from '../core/modules/moduleRegistry.js';
import type { WorkflowRunnerControlFacade, WorkflowRunnerClaimReceipt, WorkflowRunnerAttemptReceipt, WorkflowLeaseCapability, RegisterWorkflowWorkerRequest, RenewWorkflowWorkerRequest, RevokeWorkflowWorkerRequest, WorkflowWorkerRegistration, WorkflowProfileFacade, WorkflowContextService, WorkflowAttemptManifestService, WorkflowAttemptManifest, WorkflowToolManifestEntry } from '../core/workflow/index.js';
import { projectSelectedWorkflowToolManifestEntries } from '../core/workflow/WorkflowAttemptManifestService.js';

export interface WorkerControlProtocol {
  register(request: RegisterWorkflowWorkerRequest): Promise<{ readonly status: 'created' | 'unchanged'; readonly registration: WorkflowWorkerRegistration }>;
  renew(request: RenewWorkflowWorkerRequest): Promise<WorkflowWorkerRegistration>;
  revoke?(request: RevokeWorkflowWorkerRequest): Promise<WorkflowWorkerRegistration>;
  claim(request: Parameters<WorkflowRunnerControlFacade['claimOne']>[0]): Promise<{ readonly claim: WorkflowRunnerClaimReceipt; readonly manifest: WorkflowAttemptManifest } | null>;
  heartbeat(request: Parameters<WorkflowRunnerControlFacade['heartbeat']>[0]): Promise<WorkflowLeaseCapability>;
  complete(request: Parameters<WorkflowRunnerControlFacade['complete']>[0]): Promise<WorkflowRunnerAttemptReceipt>;
  fail(request: Parameters<WorkflowRunnerControlFacade['fail']>[0]): Promise<WorkflowRunnerAttemptReceipt>;
  release(request: Parameters<WorkflowRunnerControlFacade['release']>[0]): Promise<WorkflowRunnerAttemptReceipt>;
  markExecutedNotRecorded(request: Parameters<WorkflowRunnerControlFacade['markExecutedNotRecorded']>[0]): Promise<WorkflowRunnerAttemptReceipt>;
  attemptStatus(request: { readonly capability: WorkflowLeaseCapability }): Promise<WorkflowRunnerAttemptReceipt | null>;
}

export interface WorkerControlProtocolOptions {
  readonly control: WorkflowRunnerControlFacade;
  readonly workers: import('../core/workflow/contracts.js').WorkflowWorkerRegistrationFacade;
  readonly profiles: WorkflowProfileFacade;
  readonly modules: ModuleRegistry;
  readonly context: WorkflowContextService;
  readonly manifests: WorkflowAttemptManifestService;
}

/** Server-owned DTO composition for the externally restartable worker protocol. */
export class VectorWorkerControlProtocol implements WorkerControlProtocol {
  private readonly control: WorkflowRunnerControlFacade;
  private readonly workers: WorkerControlProtocolOptions['workers'];
  private readonly profiles: WorkflowProfileFacade;
  private readonly modules: ModuleRegistry;
  private readonly context: WorkflowContextService;
  private readonly manifests: WorkflowAttemptManifestService;

  constructor(options: WorkerControlProtocolOptions) {
    this.control = options.control;
    this.workers = options.workers;
    this.profiles = options.profiles;
    this.modules = options.modules;
    this.context = options.context;
    this.manifests = options.manifests;
  }

  register(request: RegisterWorkflowWorkerRequest) { return this.control.registerWorker(request); }
  renew(request: RenewWorkflowWorkerRequest) { return this.control.renewWorker(request); }
  revoke(request: RevokeWorkflowWorkerRequest) { return this.workers.revoke(request); }

  async claim(request: Parameters<WorkflowRunnerControlFacade['claimOne']>[0]): Promise<{ readonly claim: WorkflowRunnerClaimReceipt; readonly manifest: WorkflowAttemptManifest } | null> {
    const claim = await this.control.claimOne(request);
    if (!claim) return null;
    const registration = await this.workers.getActive(request.workerInstance);
    if (!registration || registration.registrationGeneration !== request.registrationGeneration) throw new Error('WORKFLOW_WORKER_NOT_ACTIVE');
    const requirement = claim.attempt.target?.executionRequirement;
    if (!requirement) throw new Error('WORKFLOW_MANIFEST_EXECUTION_REQUIREMENT_MISSING');
    const profile = await this.profiles.getExact(requirement.profileId, requirement.profileDeclarationVersion);
    if (!profile) throw new Error('WORKFLOW_MANIFEST_PROFILE_UNAVAILABLE');
    const selected = new Set(profile.allowedToolOperationIds);
    const definitions = this.modules.getAll().flatMap((loaded) => loaded.module.agentToolDefinitions ?? [])
      .filter((definition) => definition.profileId === profile.profileId && definition.profileDeclarationVersion === profile.declarationVersion);
    const tools: readonly WorkflowToolManifestEntry[] = projectSelectedWorkflowToolManifestEntries(definitions, selected);
    const context = await this.context.compile({ capability: claim.capability });
    const manifest = this.manifests.assemble({
      claim,
      registrationGeneration: registration.registrationGeneration,
      registrationDigest: registration.registrationDigest,
      profileId: profile.profileId,
      profileDeclarationVersion: profile.declarationVersion,
      grantDigest: registration.grantDigest,
      context: { status: context.status, bundle: context.bundle, redactions: context.redactions.map((item) => item.reasonCode), omissions: context.omissions.map((item) => item.reasonCode) },
      tools,
    });
    return Object.freeze({ claim, manifest });
  }

  heartbeat(request: Parameters<WorkflowRunnerControlFacade['heartbeat']>[0]) { return this.control.heartbeat(request); }
  complete(request: Parameters<WorkflowRunnerControlFacade['complete']>[0]) { return this.control.complete(request); }
  fail(request: Parameters<WorkflowRunnerControlFacade['fail']>[0]) { return this.control.fail(request); }
  release(request: Parameters<WorkflowRunnerControlFacade['release']>[0]) { return this.control.release(request); }
  markExecutedNotRecorded(request: Parameters<WorkflowRunnerControlFacade['markExecutedNotRecorded']>[0]) { return this.control.markExecutedNotRecorded(request); }
  attemptStatus(request: { readonly capability: WorkflowLeaseCapability }) { return this.control.getAttemptStatus(request); }
}