import type { StorageProvider } from '../contracts/StorageProvider.js';
import { DenyAllCrossNamespacePolicy, type CrossNamespaceAuthorizationPolicy } from '../relationships/crossNamespacePolicy.js';
import { traverseGraph, type TraversalEdge, type TraversalPath } from '../traversal/GraphTraversalService.js';

export interface CurrentContextRecord {
  readonly logicalId: string;
  readonly logicalType: string;
  readonly title?: string | null;
  readonly summary?: string | null;
}
export interface CurrentContextRepository { listRecords(namespace: string): Promise<readonly CurrentContextRecord[]>; listEdges(namespace: string): Promise<readonly TraversalEdge[]>; }
export interface SemanticContextSeed { readonly logicalId: string; readonly similarity: number; readonly namespace?: string; }
export interface CurrentContextRequest { readonly anchor: string; readonly semanticSeeds?: readonly SemanticContextSeed[]; readonly allowedPredicates: readonly string[]; readonly maxDepth?: number; readonly maxNodes?: number; readonly maxPaths?: number; }
export interface CurrentContextWarning { readonly code: 'ANCHOR_NOT_FOUND' | 'TRAVERSAL_TRUNCATED'; readonly message: string; readonly details?: Readonly<Record<string, unknown>>; }
export interface CurrentContextItem extends CurrentContextRecord { readonly includedBecause: string; }
export interface CurrentContextResult {
  readonly anchor: string;
  readonly records: readonly CurrentContextItem[];
  readonly directRecords: readonly CurrentContextItem[];
  readonly paths: readonly TraversalPath[];
  readonly warnings: readonly CurrentContextWarning[];
  readonly bounds: { readonly maxDepth: number; readonly maxNodes: number; readonly maxPaths: number };
  readonly truncated: readonly ('depth' | 'nodes' | 'paths')[];
}

/** Read-only current-state context assembly over explicit, canonical relationship edges. */
export class CurrentContextService {
  constructor(private readonly repository: CurrentContextRepository, private readonly policy: CrossNamespaceAuthorizationPolicy = new DenyAllCrossNamespacePolicy()) {}
  async get(namespace: string, request: CurrentContextRequest): Promise<CurrentContextResult> {
    const [records, edges] = await Promise.all([this.repository.listRecords(namespace), this.repository.listEdges(namespace)]);
    const types = new Map(records.map((record) => [record.logicalId, record]));
    const authorizedSeeds = await Promise.all((request.semanticSeeds ?? []).map(async (seed) => {
      const targetNamespace = seed.namespace?.trim() || namespace;
      if (targetNamespace === namespace) return seed;
      await this.policy.canTraverse({ requestingNamespace: namespace, target: { namespace: targetNamespace, logicalId: seed.logicalId } });
      // This local repository never loads another namespace. Even an allowed future target
      // must enter through the Phase 04 federated traversal facade, not this seed shortcut.
      return undefined;
    }));
    const semanticSeeds = authorizedSeeds
      .filter((seed): seed is SemanticContextSeed => seed !== undefined)
      .filter((seed) => seed.logicalId.trim() !== '' && Number.isFinite(seed.similarity) && types.has(seed.logicalId) && seed.logicalId !== request.anchor)
      .sort((left, right) => right.similarity - left.similarity || left.logicalId.localeCompare(right.logicalId))
      .filter((seed, index, values) => values.findIndex((candidate) => candidate.logicalId === seed.logicalId) === index);
    const graph = traverseGraph({ anchor: request.anchor, additionalAnchors: semanticSeeds.map((seed) => seed.logicalId), allowedPredicates: request.allowedPredicates, maxDepth: request.maxDepth, maxNodes: request.maxNodes, maxPaths: request.maxPaths, edges });
    const pathsByNode = new Map<string, TraversalPath[]>();
    for (const path of graph.paths) { const node = path.nodes.at(-1)!; pathsByNode.set(node, [...(pathsByNode.get(node) ?? []), path]); }
    const semanticSeedsById = new Map(semanticSeeds.map((seed) => [seed.logicalId, seed]));
    const item = (logicalId: string): CurrentContextItem => {
      const paths = pathsByNode.get(logicalId) ?? [];
      const semanticSeed = semanticSeedsById.get(logicalId);
      return {
        ...(types.get(logicalId) ?? { logicalId, logicalType: 'unknown' }),
        includedBecause: logicalId === request.anchor
          ? 'anchor'
          : paths.length > 0
            ? because(paths)
            : semanticSeed
              ? `semantic-only, similarity ${semanticSeed.similarity.toFixed(2)}`
              : because(paths),
      };
    };
    const warnings: CurrentContextWarning[] = [];
    if (!types.has(request.anchor)) warnings.push({ code: 'ANCHOR_NOT_FOUND', message: `Anchor '${request.anchor}' is not a current record.` });
    if (graph.truncated.length) warnings.push({ code: 'TRAVERSAL_TRUNCATED', message: 'Traversal reached one or more configured bounds.', details: { truncated: graph.truncated } });
    return { anchor: request.anchor, records: graph.nodes.map(item), directRecords: graph.paths.filter((path) => path.steps.length === 1).map((path) => item(path.nodes.at(-1)!)).sort((a, b) => a.logicalId.localeCompare(b.logicalId)), paths: graph.paths, warnings, bounds: graph.bounds, truncated: graph.truncated };
  }
}

function because(paths: readonly TraversalPath[]): string {
  const path = [...paths].sort((a, b) => a.steps.length - b.steps.length || a.nodes.join(':').localeCompare(b.nodes.join(':')))[0];
  return path ? `path:${path.steps.map((step) => `${step.relationshipId}:${step.predicate}`).join('>')}` : 'returned-by-current-graph';
}

export class PostgresCurrentContextRepository implements CurrentContextRepository {
  constructor(private readonly storage: StorageProvider) {}
  listRecords(namespace: string): Promise<readonly CurrentContextRecord[]> {
    return this.storage.query<CurrentContextRecord>(`SELECT lr.logical_id AS "logicalId", lr.logical_type AS "logicalType", rv.title, rv.summary
      FROM logical_records lr
      JOIN record_versions rv ON rv.record_id = lr.current_record_id AND rv.namespace = lr.namespace
      WHERE lr.namespace = $1`, [namespace]);
  }
  listEdges(namespace: string): Promise<readonly TraversalEdge[]> {
    return this.storage.query<TraversalEdge>(`SELECT r.relationship_id AS "relationshipId", r.relationship_type AS predicate, definition.policy ->> 'inversePredicate' AS "inversePredicate", r.from_logical_id AS source, r.to_logical_id AS target FROM relationships r JOIN logical_records source ON source.namespace = r.namespace AND source.logical_id = r.from_logical_id JOIN logical_records target ON target.namespace = r.namespace AND target.logical_id = r.to_logical_id LEFT JOIN active_relationship_definitions definition ON definition.namespace = r.namespace AND definition.definition_logical_id = r.definition_logical_id WHERE r.namespace = $1 AND r.endpoint_resolution = 'resolved' AND r.from_logical_id IS NOT NULL AND r.to_logical_id IS NOT NULL ORDER BY r.relationship_id`, [namespace]);
  }
}