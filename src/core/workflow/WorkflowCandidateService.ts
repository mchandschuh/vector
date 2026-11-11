import type { RecordWorkflowCandidateRequest, WorkflowCandidateFacade, WorkflowCandidateReceipt, WorkflowCandidateRepository } from './contracts.js';

/** Generic public façade over token-fenced observed-candidate state. */
export class WorkflowCandidateService implements WorkflowCandidateFacade {
  constructor(private readonly candidates: WorkflowCandidateRepository) {}

  record(request: RecordWorkflowCandidateRequest): Promise<WorkflowCandidateReceipt> { return this.candidates.record(request); }
  get(attemptId: string, candidateSequence: number): Promise<WorkflowCandidateReceipt | null> { return this.candidates.get(attemptId, candidateSequence); }
}