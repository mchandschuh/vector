import { createRunIngestionCommands } from './RunIngestionCommands.mjs';
import { createSnapshotCommands } from './SnapshotCommands.mjs';

type Receipt = { logicalId: string; recordId: string };
type CommandContext = { namespace: string; dryRun: boolean; clock: { now(): Date }; records: { get(logicalId: string, namespace: string): Promise<any>; create(input: any): Promise<Receipt> }; workflowCandidates: { record(input: any): Promise<any> } };
type ModuleRuntime = { config: { modules: { trustedLocalRoots: readonly string[] }; cwd: string } };

/** Module-private bridge from runner-observed capture into existing public Phase 02 ingestion. */
export class RunnerIngestionCoordinator {
  constructor(private readonly ingestion:{ingest(input:any):Promise<{run:{recordId:string,logicalId:string},result:{recordId:string,logicalId:string}}>},private readonly candidates:{record(input:any):Promise<any>;get(attemptId:string,candidateSequence:number):Promise<any>},private readonly capture:{ingestCandidate(repository:string,oid:string):Promise<{logicalId:string,recordId:string}>;captureSnapshot(worktree:string):Promise<{logicalId:string,recordId:string}>}){}
  async submit(input:{capability:any;sourceIdempotencyKey:string;candidateSequence:number;repository:string;candidateOid:string;worktree:string;command:{name:string;exitCode:number;output:string};repairBudget:number;agentClaim?:unknown}){
    if(input.agentClaim!==undefined||!input.candidateOid||!input.worktree)throw new Error('RUNNER_CAPTURE_REQUIRED');
    const existing=await this.candidates.get(input.capability.attemptId,input.candidateSequence);if(existing)return existing;
    const [candidate,snapshot]=await Promise.all([this.capture.ingestCandidate(input.repository,input.candidateOid),this.capture.captureSnapshot(input.worktree)]);
    const summary=safe(input.command.output);const ingested=await this.ingestion.ingest({kind:'test',sourceAuthority:{system:'runner',externalId:input.capability.workerInstance},idempotencyKey:input.sourceIdempotencyKey,command:input.command.name,actorKind:'service',actorId:input.capability.workerInstance,result:{outcome:input.command.exitCode===0?'passed':'failed',summary,coverage:'complete',exitCode:input.command.exitCode,artifact:{availability:'unavailable'}}});
    const receipts=[{kind:'candidate',...candidate},{kind:'snapshot',...snapshot},{kind:'run',...ingested.run},{kind:'result',...ingested.result}];
    return this.candidates.record({capability:input.capability,sourceIdempotencyKey:input.sourceIdempotencyKey,candidateSequence:input.candidateSequence,receipts,repairBudget:input.repairBudget,...(input.command.exitCode===0?{}:{feedback:summary})});
  }
}
/**
 * Compose only public SDLC command façades with the generic candidate façade. The runner host,
 * not the implementor, calls this adapter while it still owns the isolated worktree.
 */
export function createRunnerObservationCoordinator(runtime: ModuleRuntime, context: CommandContext): RunnerIngestionCoordinator {
  const [snapshot,,, ingestCommit] = createSnapshotCommands(runtime as any);
  const [run] = createRunIngestionCommands();
  return new RunnerIngestionCoordinator({ ingest: async (input) => {
    const receipt = await run.run(input, context as any);
    if (receipt.status !== 'ingested' || !receipt.run?.record || !receipt.result?.record) throw new Error('RUNNER_INGESTION_RECEIPT_INVALID');
    return { run: receipt.run.record, result: receipt.result.record };
  } }, { record: (input) => context.workflowCandidates.record(input), get: (attemptId, candidateSequence) => context.workflowCandidates.get(attemptId, candidateSequence) }, {
    ingestCandidate: async (repository, oid) => {
      const receipt = await ingestCommit.run({ repository, oid }, context as any);
      if (!['ingested', 'reused'].includes(receipt.status) || !receipt.projection?.recordId) throw new Error('RUNNER_CANDIDATE_RECEIPT_INVALID');
      return receipt.projection;
    },
    captureSnapshot: async (worktree) => {
      const receipt = await snapshot.run({ path: worktree }, context as any);
      if (!['captured', 'reused'].includes(receipt.status) || !receipt.snapshot?.recordId) throw new Error('RUNNER_SNAPSHOT_RECEIPT_INVALID');
      return receipt.snapshot;
    },
  });
}
function safe(v:string){return v.replace(/(?:password|secret|token|api[_-]?key)\s*[=:]\s*\S+/gi,'[REDACTED]').slice(0,2000);}