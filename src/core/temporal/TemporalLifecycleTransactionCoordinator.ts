import type { StorageProvider, StorageProviderTx } from '../contracts/StorageProvider.js';
import { TemporalPostgresRepository, type LifecycleEventWrite, type TemporalRevisionWrite, type TemporalSegmentWrite } from './TemporalPostgresRepository.js';

export interface TemporalLifecycleTransactionPlan {
  readonly writeCandidateRecord: (tx: StorageProviderTx) => Promise<void>;
  readonly segment: TemporalSegmentWrite;
  readonly revision: TemporalRevisionWrite;
  readonly event: LifecycleEventWrite;
  /** Synchronous projection acknowledgement. Throwing rolls back the complete transition. */
  readonly acknowledgeProjection: (tx: StorageProviderTx, sourceSequence: string) => Promise<void>;
}

export interface TemporalLifecycleTransitionWrite {
  readonly predecessorSegmentId?: string;
  readonly segment: TemporalSegmentWrite;
  readonly revision: TemporalRevisionWrite;
  readonly event: LifecycleEventWrite;
}
export interface TemporalLifecycleMultiTransactionPlan {
  readonly writeCandidateRecord: (tx: StorageProviderTx) => Promise<void>;
  readonly transitions: readonly TemporalLifecycleTransitionWrite[];
  readonly acknowledgeProjection: (tx: StorageProviderTx, sourceSequences: readonly string[]) => Promise<void>;
}

export interface TemporalLifecycleTransactionReceipt {
  readonly namespace: string;
  readonly segmentId: string;
  readonly revisionId: string;
  readonly eventId: string;
  readonly sourceSequence: string;
}

/** Core-owned root transaction for an already-classified lifecycle transition. */
export class TemporalLifecycleTransactionCoordinator {
  private readonly repository: TemporalPostgresRepository;

  constructor(private readonly storage: Pick<StorageProvider, 'withTransaction'>) {
    this.repository = new TemporalPostgresRepository(storage);
  }

  async execute(plan: TemporalLifecycleTransactionPlan): Promise<TemporalLifecycleTransactionReceipt> {
    return this.storage.withTransaction(async (tx) => {
      return this.executeInTransaction(tx, plan);
    });
  }
  async executeInTransaction(tx: StorageProviderTx, plan: TemporalLifecycleTransactionPlan): Promise<TemporalLifecycleTransactionReceipt> {
    await plan.writeCandidateRecord(tx);
    await this.repository.createSegmentInTransaction(tx, plan.segment);
    await this.repository.appendRevisionInTransaction(tx, plan.revision);
    const sourceSequence = await this.repository.appendEventInTransaction(tx, plan.event);
    await plan.acknowledgeProjection(tx, sourceSequence);
    return { namespace: plan.segment.namespace, segmentId: plan.segment.segmentId, revisionId: plan.revision.revisionId, eventId: plan.event.eventId, sourceSequence };
  }
  /** Same root boundary for every manifest-selected successor; empty transitions are valid explicit non-carry. */
  async executeMany(plan: TemporalLifecycleMultiTransactionPlan): Promise<readonly TemporalLifecycleTransactionReceipt[]> {
    return this.storage.withTransaction(async (tx) => {
      return this.executeManyInTransaction(tx, plan);
    });
  }
  async executeManyInTransaction(tx: StorageProviderTx, plan: TemporalLifecycleMultiTransactionPlan): Promise<readonly TemporalLifecycleTransactionReceipt[]> {
    await plan.writeCandidateRecord(tx);
    const receipts: TemporalLifecycleTransactionReceipt[] = [];
    for (const transition of plan.transitions) {
      if (transition.predecessorSegmentId) await this.repository.closeEffectiveRevisionInTransaction(tx, { segmentId: transition.predecessorSegmentId, txTo: transition.revision.txFrom });
      await this.repository.createSegmentInTransaction(tx, transition.segment);
      await this.repository.appendRevisionInTransaction(tx, transition.revision);
      const sourceSequence = await this.repository.appendEventInTransaction(tx, transition.event);
      receipts.push({ namespace: transition.segment.namespace, segmentId: transition.segment.segmentId, revisionId: transition.revision.revisionId, eventId: transition.event.eventId, sourceSequence });
    }
    await plan.acknowledgeProjection(tx, receipts.map((receipt) => receipt.sourceSequence));
    return receipts;
  }
}