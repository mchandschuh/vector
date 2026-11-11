export interface TraversalEdge { readonly relationshipId: string; readonly predicate: string; readonly inversePredicate?: string; readonly source: string; readonly target: string; }
export interface TraversalRequest { readonly anchor: string; readonly additionalAnchors?: readonly string[]; readonly edges: readonly TraversalEdge[]; readonly allowedPredicates: readonly string[]; readonly maxDepth?: number; readonly maxNodes?: number; readonly maxPaths?: number; }
export interface TraversalStep { readonly relationshipId: string; readonly predicate: string; readonly direction: 'outgoing' | 'incoming'; readonly from: string; readonly to: string; }
export interface TraversalPath { readonly nodes: readonly string[]; readonly steps: readonly TraversalStep[]; }
export interface TraversalResult { readonly anchor: string; readonly paths: readonly TraversalPath[]; readonly nodes: readonly string[]; readonly bounds: { readonly maxDepth: number; readonly maxNodes: number; readonly maxPaths: number }; readonly truncated: readonly ('depth' | 'nodes' | 'paths')[]; }
export const DEFAULT_TRAVERSAL_BOUNDS = { maxDepth: 3, maxNodes: 100, maxPaths: 100 } as const;

/** Deterministic, bounded current-state graph traversal. It never invents an edge. */
export function traverseGraph(request: TraversalRequest): TraversalResult {
  const bounds = { maxDepth: request.maxDepth ?? DEFAULT_TRAVERSAL_BOUNDS.maxDepth, maxNodes: request.maxNodes ?? DEFAULT_TRAVERSAL_BOUNDS.maxNodes, maxPaths: request.maxPaths ?? DEFAULT_TRAVERSAL_BOUNDS.maxPaths };
  const allowed = new Set(request.allowedPredicates); const edges = request.edges.filter((edge) => allowed.has(edge.predicate)).sort((a, b) => a.relationshipId.localeCompare(b.relationshipId));
  const anchors = [request.anchor, ...(request.additionalAnchors ?? [])].filter((anchor, index, values) => anchor.trim() !== '' && values.indexOf(anchor) === index);
  const paths: TraversalPath[] = []; const nodes = new Set<string>(); const truncated = new Set<'depth' | 'nodes' | 'paths'>(); const queue: TraversalPath[] = [];
  for (const anchor of anchors) {
    if (nodes.size >= bounds.maxNodes) { truncated.add('nodes'); break; }
    nodes.add(anchor); queue.push({ nodes: [anchor], steps: [] });
  }
  while (queue.length) {
    const path = queue.shift()!; const current = path.nodes.at(-1)!;
    if (path.steps.length === bounds.maxDepth) { if (edges.some((edge) => edge.source === current || edge.target === current)) truncated.add('depth'); continue; }
    for (const edge of edges) {
      const outgoing = edge.source === current; const incoming = edge.target === current; if (!outgoing && !incoming) continue;
      const next = outgoing ? edge.target : edge.source; if (path.nodes.includes(next)) continue;
      if (!nodes.has(next) && nodes.size >= bounds.maxNodes) { truncated.add('nodes'); continue; }
      const step: TraversalStep = { relationshipId: edge.relationshipId, predicate: outgoing ? edge.predicate : edge.inversePredicate ?? edge.predicate, direction: outgoing ? 'outgoing' : 'incoming', from: current, to: next };
      const nextPath = { nodes: [...path.nodes, next], steps: [...path.steps, step] }; nodes.add(next);
      if (paths.length >= bounds.maxPaths) { truncated.add('paths'); continue; }
      paths.push(nextPath); queue.push(nextPath);
    }
  }
  return { anchor: request.anchor, paths, nodes: [...nodes].sort(), bounds, truncated: [...truncated].sort() as TraversalResult['truncated'] };
}