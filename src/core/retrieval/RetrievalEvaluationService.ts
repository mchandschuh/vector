import type { IdGenerator } from '../contracts/IdGenerator.js';
import type { RecordService } from '../storage/RecordService.js';

export interface RetrievalEvaluationCase { readonly id: string; readonly relevantIds: readonly string[]; readonly allSupportIds?: readonly string[]; readonly rankedIds: readonly string[]; readonly contextTokens: number; readonly relevantContextTokens: number; }
export interface RetrievalEvaluationConfiguration { readonly embeddingProvider: string; readonly embeddingModel: string; readonly embeddingVersion: string; readonly fusionMethod: string; readonly bounds: Readonly<Record<string, number>>; readonly k: number; }
export interface RetrievalEvaluationInput { readonly namespace: string; readonly configuration: RetrievalEvaluationConfiguration; readonly cases: readonly RetrievalEvaluationCase[]; }
export interface RetrievalEvaluationMetrics { readonly precisionAtK: number; readonly recallAtK: number; readonly ndcgAtK: number; readonly multiHopAllSupportRecall: number; readonly contextTokenEfficiency: number; }
export interface RetrievalEvaluationResult { readonly metrics: RetrievalEvaluationMetrics; readonly caseCount: number; readonly configuration: RetrievalEvaluationConfiguration; readonly record?: { readonly logicalId: string; readonly recordId: string; readonly version: number; }; }

/** Generic deterministic metrics evaluator; caller-owned fixture vocabulary never enters core. */
export class RetrievalEvaluationService {
  constructor(private readonly records: RecordService, private readonly ids: IdGenerator, private readonly now: () => string) {}
  evaluate(input: RetrievalEvaluationInput): RetrievalEvaluationResult {
    const { configuration, cases } = input;
    if (!Number.isSafeInteger(configuration.k) || configuration.k < 1) throw new RetrievalEvaluationError('configuration.k must be a positive safe integer.');
    if (!configuration.embeddingProvider || !configuration.embeddingModel || !configuration.embeddingVersion || !configuration.fusionMethod || cases.length === 0) throw new RetrievalEvaluationError('configuration identity and at least one evaluation case are required.');
    let precision = 0; let recall = 0; let ndcg = 0; let support = 0; let efficiency = 0;
    for (const test of cases) {
      if (!test.id || !unique(test.relevantIds) || !unique(test.rankedIds) || test.contextTokens < 0 || test.relevantContextTokens < 0 || test.relevantContextTokens > test.contextTokens) throw new RetrievalEvaluationError(`Invalid evaluation case '${test.id}'.`);
      const relevant = new Set(test.relevantIds); const ranked = test.rankedIds.slice(0, configuration.k);
      const hits = ranked.filter((id) => relevant.has(id)).length;
      precision += hits / configuration.k;
      recall += relevant.size === 0 ? 1 : hits / relevant.size;
      const dcg = ranked.reduce((sum, id, index) => sum + (relevant.has(id) ? 1 / Math.log2(index + 2) : 0), 0);
      const ideal = Array.from({ length: Math.min(relevant.size, configuration.k) }, (_, index) => 1 / Math.log2(index + 2)).reduce((sum, value) => sum + value, 0);
      ndcg += ideal === 0 ? 1 : dcg / ideal;
      const allSupport = test.allSupportIds ?? test.relevantIds;
      support += allSupport.every((id) => ranked.includes(id)) ? 1 : 0;
      efficiency += test.contextTokens === 0 ? 1 : test.relevantContextTokens / test.contextTokens;
    }
    const count = cases.length;
    return { caseCount: count, configuration, metrics: Object.freeze({ precisionAtK: precision / count, recallAtK: recall / count, ndcgAtK: ndcg / count, multiHopAllSupportRecall: support / count, contextTokenEfficiency: efficiency / count }) };
  }
  async run(input: RetrievalEvaluationInput, options: { readonly dryRun?: boolean } = {}): Promise<RetrievalEvaluationResult> {
    const evaluated = this.evaluate(input); if (options.dryRun) return evaluated;
    const created = await this.records.create({ namespace: input.namespace, logicalId: this.ids.generate('retrieval_evaluation_'), logicalType: 'retrieval-evaluation-result', recordKind: 'internal', title: `Retrieval evaluation ${this.now()}`, payload: { ...evaluated, evaluatedAt: this.now() } });
    return { ...evaluated, record: { logicalId: created.logicalId, recordId: created.recordId, version: created.version } };
  }
}
export class RetrievalEvaluationError extends Error { readonly code = 'RETRIEVAL_EVALUATION_INVALID' as const; constructor(message: string) { super(message); this.name = 'RetrievalEvaluationError'; } }
function unique(values: readonly string[]): boolean { return new Set(values).size === values.length; }