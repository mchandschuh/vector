import type { Clock } from '../contracts/Clock.js';
import type { IdGenerator } from '../contracts/IdGenerator.js';
import type { StorageProvider } from '../contracts/StorageProvider.js';
import type { AssertionActor } from '../assertions/contracts.js';
import type { SupportStatus, TemporalState, ValidTime } from './values.js';
import { TemporalPostgresRepository } from './TemporalPostgresRepository.js';

export interface TemporalCorrectionRequest {
  readonly namespace: string;
  readonly segmentId: string;
  readonly expectedRevisionId: string;
  readonly validTime: ValidTime;
  readonly actor: AssertionActor;
  readonly correlationId?: string;
}

export interface TemporalCorrectionReceipt {
  readonly namespace: string;
  readonly segmentId: string;
  readonly expectedRevisionId: string;
  readonly revisionId: string;
  readonly eventId: string;
  readonly recordedAt: string;
  readonly correlationId?: string;
}

/** Core application facade for append-only temporal correction; commands receive this, never a repository. */
export class TemporalCorrectionService {
  private readonly repository: TemporalPostgresRepository;

  constructor(
    private readonly storage: Pick<StorageProvider, 'withTransaction'>,
    private readonly ids: Pick<IdGenerator, 'generate'>,
    private readonly clock: Clock,
  ) { this.repository = new TemporalPostgresRepository(storage); }

  async correct(input: TemporalCorrectionRequest): Promise<TemporalCorrectionReceipt> {
    const recordedAt = this.clock.now();
    const revisionId = this.ids.generate('rev_');
    const eventId = this.ids.generate('evt_');
    try {
      await this.storage.withTransaction((tx) => this.repository.correctInTransaction(tx, {
        namespace: input.namespace,
        segmentId: input.segmentId,
        expectedRevisionId: input.expectedRevisionId,
        revisionId,
        eventId,
        kind: 'correct',
        state: 'active' as TemporalState,
        supportStatus: 'direct' as SupportStatus,
        validTime: input.validTime,
        txFrom: recordedAt,
        actor: input.actor,
        createdAt: recordedAt,
        correlationId: input.correlationId,
      }));
    } catch (error) {
      if (error instanceof Error && error.message.includes('TEMPORAL_STALE_REVISION')) {
        throw Object.assign(new Error('Temporal correction revision is stale.'), { code: 'TEMPORAL_REVISION_CONFLICT', recovery: 'Query the segment again and retry with its current revision ID.' });
      }
      throw error;
    }
    return { namespace: input.namespace, segmentId: input.segmentId, expectedRevisionId: input.expectedRevisionId, revisionId, eventId, recordedAt, ...(input.correlationId ? { correlationId: input.correlationId } : {}) };
  }
}