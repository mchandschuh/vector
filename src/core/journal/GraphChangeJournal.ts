import type { StorageProviderTx } from '../contracts/StorageProvider.js';
import type { QualifiedRecordVersionRef } from '../relationships/references.js';

export type GraphChangeKind = 'record-created' | 'record-version-created' | 'relationship-created' | 'relationship-retired';
export interface GraphChangeCausation { readonly kind: 'agent-materialization' | 'human-action' | 'core-operation'; readonly attemptId?: string; readonly definitionId?: string; readonly materializationReceiptId?: string; readonly parentSequences?: readonly bigint[]; }
export interface GraphChangeInput { readonly namespace: string; readonly transactionId: string; readonly committedAt?: string; readonly kind: GraphChangeKind; readonly recordRef?: QualifiedRecordVersionRef; readonly relationship?: { readonly relationshipId: string; readonly predicate: string; readonly from: QualifiedRecordVersionRef; readonly to: QualifiedRecordVersionRef }; readonly causation?: GraphChangeCausation; }
export interface GraphChange extends GraphChangeInput { readonly sequence: bigint; readonly committedAt: string; }
export interface ReadContiguousRequest { readonly namespace: string; readonly afterSequence: bigint; readonly limit: number; }
export interface ReadContiguousResult { readonly namespace: string; readonly afterSequence: bigint; readonly throughSequence: bigint; readonly rows: readonly GraphChange[]; }
export interface GraphChangeJournalEmitter { appendInTransaction(tx: StorageProviderTx, change: GraphChangeInput): Promise<GraphChange>; }
export interface GraphChangeJournalReader { readContiguous(request: ReadContiguousRequest): Promise<ReadContiguousResult>; head(namespace: string): Promise<bigint>; }

export class PostgresGraphChangeJournal implements GraphChangeJournalEmitter, GraphChangeJournalReader {
  constructor(private readonly storage: { query<T = unknown>(sql: string, params?: unknown[]): Promise<T[]> }) {}
  async appendInTransaction(tx: StorageProviderTx, change: GraphChangeInput): Promise<GraphChange> {
    if (!change.namespace.trim() || !change.transactionId.trim()) throw new Error('GRAPH_CHANGE_INVALID');
    const committedAt = change.committedAt ?? new Date().toISOString();
    const heads = await tx.query<{ next_sequence: string }>('SELECT next_sequence FROM graph_change_journal_heads WHERE namespace = $1 FOR UPDATE', [change.namespace]);
    const sequence = heads.length ? BigInt(heads[0].next_sequence) : 1n;
    if (heads.length) await tx.execute('UPDATE graph_change_journal_heads SET next_sequence = $2 WHERE namespace = $1', [change.namespace, (sequence + 1n).toString()]);
    else await tx.execute('INSERT INTO graph_change_journal_heads(namespace, next_sequence) VALUES ($1, $2)', [change.namespace, '2']);
    await tx.execute('INSERT INTO graph_change_journal(sequence, namespace, transaction_id, committed_at, kind, record_ref, relationship, causation) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [sequence.toString(), change.namespace, change.transactionId, committedAt, change.kind, change.recordRef ? JSON.stringify(change.recordRef) : null, change.relationship ? JSON.stringify(change.relationship) : null, change.causation ? JSON.stringify(change.causation) : null]);
    return Object.freeze({ ...change, sequence, committedAt });
  }
  async readContiguous(request: ReadContiguousRequest): Promise<ReadContiguousResult> {
    if (!request.namespace.trim() || !Number.isInteger(request.limit) || request.limit < 1 || request.limit > 1000 || request.afterSequence < 0n) throw new Error('GRAPH_CHANGE_READ_INVALID');
    const rows = await this.storage.query<{ sequence: string; namespace: string; transaction_id: string; committed_at: string; kind: GraphChangeKind; record_ref: QualifiedRecordVersionRef | null; relationship: GraphChange['relationship'] | null; causation: GraphChangeCausation | null }>('SELECT sequence, namespace, transaction_id, committed_at, kind, record_ref, relationship, causation FROM graph_change_journal WHERE namespace = $1 AND sequence > $2 ORDER BY sequence ASC LIMIT $3', [request.namespace, request.afterSequence.toString(), request.limit]);
    const changes = rows.map((row) => Object.freeze({ sequence: BigInt(row.sequence), namespace: row.namespace, transactionId: row.transaction_id, committedAt: new Date(row.committed_at).toISOString(), kind: row.kind, ...(row.record_ref ? { recordRef: row.record_ref } : {}), ...(row.relationship ? { relationship: row.relationship } : {}), ...(row.causation ? { causation: row.causation } : {}) }));
    return Object.freeze({ namespace: request.namespace, afterSequence: request.afterSequence, throughSequence: changes.length ? changes[changes.length - 1].sequence : request.afterSequence, rows: Object.freeze(changes) });
  }
  async head(namespace: string): Promise<bigint> { const rows = await this.storage.query<{ sequence: string }>('SELECT COALESCE(MAX(sequence), 0)::text AS sequence FROM graph_change_journal WHERE namespace = $1', [namespace]); return BigInt(rows[0]?.sequence ?? '0'); }
}