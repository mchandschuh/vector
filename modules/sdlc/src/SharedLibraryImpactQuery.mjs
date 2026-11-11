/**
 * Pure composition for the SDLC shared-library/component impact query (P4-08).
 *
 * Takes the P4-07 `FederatedTraversalResult` and the caller-supplied anchor
 * `QualifiedLogicalRef`, and produces a deterministic impact-result envelope that:
 *   - partitions the traversal's nodes into `dependents` (status === 'present'),
 *     `denied`, and `unavailable`, sorted by `(namespace, logicalId)`;
 *   - sorts `paths` lexicographically by node sequence then `relationshipId`;
 *   - counts only `present` nodes as dependents (denied/unavailable never
 *     inflate `dependentCount` or leak into the dependents list — P4-D5);
 *   - never mutates the P4-07 envelope: a denied/unavailable entry in the
 *     receipt is byte-for-byte identical to its P4-07 input.
 *
 * This module is pure (no I/O, no transaction, no clock, no imports from
 * `src/core/`). It is consumed by `SharedLibraryImpactCommands.mjs` and is
 * unit-tested as a pure function.
 */

/**
 * @typedef {import('../../src/core/relationships/crossNamespacePolicy.js').QualifiedLogicalRef} QualifiedLogicalRef
 *
 * @typedef {object} FederatedTraversalNode
 * @property {QualifiedLogicalRef} ref
 * @property {'present' | 'denied' | 'unavailable'} status
 * @property {string} [logicalType]   // present only when status === 'present'
 * @property {string} [reasonCode]    // present only when status !== 'present'
 *
 * @typedef {object} TraversalPath
 * @property {readonly string[]} nodes
 * @property {readonly { readonly relationshipId: string }[]} steps
 *
 * @typedef {object} FederatedTraversalResult
 * @property {QualifiedLogicalRef} anchor
 * @property {readonly FederatedTraversalNode[]} nodes
 * @property {readonly TraversalPath[]} paths
 * @property {{ readonly maxDepth: number; readonly maxNodes: number; readonly maxPaths: number }} bounds
 * @property {readonly ('depth' | 'nodes' | 'paths')[]} truncated
 *
 * @typedef {object} ImpactResult
 * @property {QualifiedLogicalRef} anchor
 * @property {number} dependentCount
 * @property {readonly FederatedTraversalNode[]} dependents
 * @property {readonly TraversalPath[]} paths
 * @property {readonly FederatedTraversalNode[]} denied
 * @property {readonly FederatedTraversalNode[]} unavailable
 * @property {{ readonly maxDepth: number; readonly maxNodes: number; readonly maxPaths: number }} bounds
 * @property {readonly ('depth' | 'nodes' | 'paths')[]} truncated
 * @property {string} [anchorLogicalType]
 */

class ImpactQueryInputError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'ImpactQueryInputError';
    this.code = code;
  }
}

/**
 * @param {QualifiedLogicalRef} anchor
 * @param {FederatedTraversalResult} traversalResult
 * @param {{ eligibleAnchorLogicalTypes?: readonly string[] }} [options]
 * @returns {ImpactResult}
 */
export function composeImpactResult(anchor, traversalResult, options) {
  if (!anchor || typeof anchor.namespace !== 'string' || typeof anchor.logicalId !== 'string') {
    throw new ImpactQueryInputError('impact query anchor must be a QualifiedLogicalRef', 'CROSS_NAMESPACE_ANCHOR_INVALID');
  }
  if (anchor.namespace.length === 0 || anchor.logicalId.length === 0) {
    throw new ImpactQueryInputError('impact query anchor namespace and logicalId must be non-empty', 'CROSS_NAMESPACE_ANCHOR_INVALID');
  }
  if (!traversalResult || !Array.isArray(traversalResult.nodes) || !Array.isArray(traversalResult.paths)) {
    throw new ImpactQueryInputError('impact query requires a FederatedTraversalResult with nodes[] and paths[]', 'CROSS_NAMESPACE_ANCHOR_INVALID');
  }

  const dependents = [];
  const denied = [];
  const unavailable = [];
  let anchorLogicalType;

  // Single pass over traversal nodes — preserves P4-07 envelope byte-for-byte;
  // never adds `logicalType`/`title`/`payload` to denied/unavailable entries.
  for (const node of traversalResult.nodes) {
    const isAnchor = node.ref.namespace === anchor.namespace && node.ref.logicalId === anchor.logicalId;
    if (node.status === 'present') {
      if (!isAnchor) {
        dependents.push(node);
      } else if (typeof node.logicalType === 'string') {
        anchorLogicalType = node.logicalType;
      }
    } else if (node.status === 'denied') {
      denied.push(node);
    } else if (node.status === 'unavailable') {
      unavailable.push(node);
    }
  }

  const sortByRef = (a, b) => {
    const ns = a.ref.namespace.localeCompare(b.ref.namespace);
    if (ns !== 0) return ns;
    return a.ref.logicalId.localeCompare(b.ref.logicalId);
  };
  dependents.sort(sortByRef);
  denied.sort(sortByRef);
  unavailable.sort(sortByRef);

  const sortPaths = (a, b) => {
    if (a.nodes.length !== b.nodes.length) return a.nodes.length - b.nodes.length;
    for (let i = 0; i < a.nodes.length; i++) {
      const c = a.nodes[i].localeCompare(b.nodes[i]);
      if (c !== 0) return c;
    }
    const aFirstId = a.steps[0]?.relationshipId ?? '';
    const bFirstId = b.steps[0]?.relationshipId ?? '';
    return aFirstId.localeCompare(bFirstId);
  };
  const paths = [...traversalResult.paths].sort(sortPaths);

  return {
    anchor,
    dependentCount: dependents.length,
    dependents,
    paths,
    denied,
    unavailable,
    bounds: traversalResult.bounds,
    truncated: traversalResult.truncated,
    ...(anchorLogicalType !== undefined ? { anchorLogicalType } : {}),
  };
}

export { ImpactQueryInputError };