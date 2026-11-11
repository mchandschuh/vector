/**
 * Federated traversal authorization and disclosure (P4-D5 / P4-07).
 *
 * Wraps the existing same-namespace `traverseGraph` service (Phase 01 Sec.7) with a
 * generic `CrossNamespacePolicy.canTraverse` filter applied to every namespace
 * boundary before any graph or semantic expansion of that namespace is attempted.
 * The requesting namespace is always loaded without a policy call (policy is a
 * cross-namespace-only gate); every other namespace reached by a cross-namespace
 * edge (a relationship assertion, per P4-D3 — same-namespace `relationships` never
 * cross a namespace boundary) is either `present` (policy allowed and the namespace
 * was reachable), `denied` (policy said no), or `unavailable` (namespace missing/
 * expired/unreachable). A `denied`/`unavailable` node is retained in the result set,
 * never silently dropped, and carries no content field beyond its status and
 * qualified reference; that namespace's own graph is never loaded, so no further
 * content leaks through it.
 *
 * This module is deliberately domain-neutral: it has no module-specific branch and
 * anchors purely on `(namespace, logicalId)` pairs supplied by the caller.
 */
import type { CrossNamespaceAuthorizationPolicy, QualifiedLogicalRef } from '../relationships/crossNamespacePolicy.js';
import { traverseGraph, type TraversalEdge, type TraversalPath, type TraversalResult } from './GraphTraversalService.js';

/** One canonical edge, with endpoints already qualified (same-namespace edges name their own namespace). */
export interface FederatedTraversalEdge {
  readonly relationshipId: string;
  readonly predicate: string;
  readonly inversePredicate?: string;
  readonly source: QualifiedLogicalRef;
  readonly target: QualifiedLogicalRef;
}

/** One namespace's locally-known nodes plus every edge where this namespace is an endpoint. */
export interface FederatedNamespaceGraph {
  readonly nodes: readonly { readonly logicalId: string; readonly logicalType: string }[];
  readonly edges: readonly FederatedTraversalEdge[];
}

/** Read-only collaborator; at most one call per namespace the traversal reaches. Never a write seam. */
export interface FederatedTraversalRepository {
  /** Returns `null` when the namespace is missing/expired/unreachable (P4-D5 "unavailable"). */
  loadNamespaceGraph(namespace: string): Promise<FederatedNamespaceGraph | null>;
}

export interface FederatedTraversalRequest {
  /** Namespace performing the traversal; also the authorization caller identity passed to the policy. */
  readonly requestingNamespace: string;
  readonly anchorLogicalId: string;
  readonly allowedPredicates: readonly string[];
  readonly maxDepth?: number;
  readonly maxNodes?: number;
  readonly maxPaths?: number;
}

export type FederatedNodeStatus = 'present' | 'denied' | 'unavailable';

/** A `denied`/`unavailable` entry never carries a content field beyond `status`/`ref`/`reasonCode` (P4-D5). */
export interface FederatedTraversalNode {
  readonly ref: QualifiedLogicalRef;
  readonly status: FederatedNodeStatus;
  /** Present only when `status === 'present'`. */
  readonly logicalType?: string;
  /** Present only when `status !== 'present'`; a stable machine-checkable code, never free-text content. */
  readonly reasonCode?: string;
}

export interface FederatedTraversalResult {
  readonly anchor: QualifiedLogicalRef;
  readonly nodes: readonly FederatedTraversalNode[];
  readonly paths: readonly TraversalPath[];
  readonly bounds: TraversalResult['bounds'];
  readonly truncated: TraversalResult['truncated'];
}

const KEY_SEPARATOR = '\u0000';

function toKey(ref: QualifiedLogicalRef): string {
  return `${ref.namespace}${KEY_SEPARATOR}${ref.logicalId}`;
}

function fromKey(key: string): QualifiedLogicalRef {
  const separatorIndex = key.indexOf(KEY_SEPARATOR);
  return { namespace: key.slice(0, separatorIndex), logicalId: key.slice(separatorIndex + 1) };
}

function toTraversalEdge(edge: FederatedTraversalEdge): TraversalEdge {
  return {
    relationshipId: edge.relationshipId,
    predicate: edge.predicate,
    ...(edge.inversePredicate ? { inversePredicate: edge.inversePredicate } : {}),
    source: toKey(edge.source),
    target: toKey(edge.target),
  };
}

/**
 * Core-only authorization filter wrapping `traverseGraph` (Phase 01 Sec.7). The
 * requesting namespace is loaded unconditionally (existing same-namespace contract,
 * unchanged). Every other namespace named by a cross-namespace edge endpoint is
 * authorized via `CrossNamespacePolicy.canTraverse` before its own graph is ever
 * loaded; expansion repeats one newly-discovered namespace at a time until no new
 * namespace is found, so a denied/unavailable namespace's own edges never surface.
 */
export class FederatedTraversalService {
  constructor(
    private readonly repository: FederatedTraversalRepository,
    private readonly policy: CrossNamespaceAuthorizationPolicy,
  ) {}

  async traverse(request: FederatedTraversalRequest): Promise<FederatedTraversalResult> {
    const requestingNamespace = request.requestingNamespace.trim();
    const anchor: QualifiedLogicalRef = { namespace: requestingNamespace, logicalId: request.anchorLogicalId };

    const statuses = new Map<string, FederatedTraversalNode>();
    const mergedEdges: TraversalEdge[] = [];
    const settledNamespaces = new Set<string>([requestingNamespace]);
    /** Namespaces that failed authorization/availability; their own graph is never loaded. */
    const blockedNamespaces = new Map<string, { readonly status: 'denied' | 'unavailable'; readonly reasonCode?: string }>();

    await this.mergeReachableNamespace(requestingNamespace, statuses, mergedEdges);

    const allowedPredicates = new Set(request.allowedPredicates);
    let discoveredNewNamespace = true;
    while (discoveredNewNamespace) {
      discoveredNewNamespace = false;
      const candidateNamespaces = new Set<string>();
      // Only discover a namespace through an edge whose predicate is actually
      // allow-listed for this traversal; an edge `traverseGraph` would filter out
      // anyway must never trigger an authorization call.
      for (const edge of mergedEdges) {
        if (!allowedPredicates.has(edge.predicate)) continue;
        candidateNamespaces.add(fromKey(edge.source).namespace);
        candidateNamespaces.add(fromKey(edge.target).namespace);
      }
      for (const namespace of candidateNamespaces) {
        if (settledNamespaces.has(namespace)) continue;
        settledNamespaces.add(namespace);
        discoveredNewNamespace = true;
        await this.authorizeAndMergeNamespace(namespace, requestingNamespace, statuses, mergedEdges, blockedNamespaces);
      }
    }

    // Final sweep: a node in a blocked namespace discovered only via an edge added
    // after that namespace was first evaluated must still resolve to the blocked
    // status, never to a default `present`.
    for (const edge of mergedEdges) {
      if (!allowedPredicates.has(edge.predicate)) continue;
      for (const ref of [fromKey(edge.source), fromKey(edge.target)]) {
        const key = toKey(ref);
        if (statuses.has(key)) continue;
        const blocked = blockedNamespaces.get(ref.namespace);
        if (blocked) statuses.set(key, { ref, status: blocked.status, ...(blocked.reasonCode ? { reasonCode: blocked.reasonCode } : {}) });
      }
    }

    const graphResult = traverseGraph({
      anchor: toKey(anchor),
      edges: mergedEdges,
      allowedPredicates: request.allowedPredicates,
      maxDepth: request.maxDepth,
      maxNodes: request.maxNodes,
      maxPaths: request.maxPaths,
    });

    const nodes: FederatedTraversalNode[] = graphResult.nodes.map((key) => statuses.get(key) ?? { ref: fromKey(key), status: 'present' });
    return { anchor, nodes, paths: graphResult.paths, bounds: graphResult.bounds, truncated: graphResult.truncated };
  }

  /** Loads and merges a namespace's own graph without any policy call (same-namespace contract). */
  private async mergeReachableNamespace(
    namespace: string,
    statuses: Map<string, FederatedTraversalNode>,
    mergedEdges: TraversalEdge[],
  ): Promise<void> {
    const graph = await this.repository.loadNamespaceGraph(namespace);
    if (!graph) return;
    for (const node of graph.nodes) {
      const ref: QualifiedLogicalRef = { namespace, logicalId: node.logicalId };
      statuses.set(toKey(ref), { ref, status: 'present', logicalType: node.logicalType });
    }
    mergedEdges.push(...graph.edges.map(toTraversalEdge));
  }

  /** Evaluates `canTraverse` for a cross-namespace target before its namespace's own graph is ever loaded. */
  private async authorizeAndMergeNamespace(
    namespace: string,
    requestingNamespace: string,
    statuses: Map<string, FederatedTraversalNode>,
    mergedEdges: TraversalEdge[],
    blockedNamespaces: Map<string, { readonly status: 'denied' | 'unavailable'; readonly reasonCode?: string }>,
  ): Promise<void> {
    const decision = await this.policy.canTraverse({ requestingNamespace, target: { namespace, logicalId: '*' } });
    if (!decision.allowed) {
      blockedNamespaces.set(namespace, { status: 'denied', ...(decision.reasonCode ? { reasonCode: decision.reasonCode } : {}) });
      return;
    }
    const graph = await this.repository.loadNamespaceGraph(namespace);
    if (!graph) {
      blockedNamespaces.set(namespace, { status: 'unavailable' });
      return;
    }
    for (const node of graph.nodes) {
      const ref: QualifiedLogicalRef = { namespace, logicalId: node.logicalId };
      const key = toKey(ref);
      if (!statuses.has(key)) statuses.set(key, { ref, status: 'present', logicalType: node.logicalType });
    }
    mergedEdges.push(...graph.edges.map(toTraversalEdge));
  }
}
