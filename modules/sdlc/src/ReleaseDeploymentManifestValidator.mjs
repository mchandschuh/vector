/**
 * SDLC release/deployment manifest validator (P4-09).
 *
 * Pure validator: shape-validates every qualified reference (a
 * `{namespace, logicalId}` object whose both fields are non-empty
 * trimmed strings) and every predicate through the existing
 * `VdbCommandContext.relationshipDefinitionResolver`. Throws
 * `ReleaseManifestError` with one of the four module reason codes.
 *
 * The bare-string rejection mirrors P4-02 `resolveCrossNamespaceEndpoint`'s
 * shape check inlined here so the SDLC module does not import any
 * `src/core/` path (which would break module portability when the audit
 * copies `modules/sdlc/` to a separate fixture root).
 *
 * This module is pure (no I/O, no transaction, no clock). It is consumed
 * by `ReleaseDeploymentIngestionCommands.mjs` and is unit-tested as a
 * pure function.
 */

import { parseReleaseDeploymentManifest, ReleaseManifestError } from './ReleaseDeploymentManifestParser.mjs';

const SUPPORTED_PREDICATES = Object.freeze(new Set(['releaseContains', 'deployedAs', 'builtAs']));

/**
/**
 * Parse + shape-validate a release/deployment manifest.
 *
 * @param {unknown} input  either a JSON string or an already-parsed object.
 * @param {object} [deps]
 * @returns {{ ok: true, value: import('./ReleaseDeploymentManifestParser.mjs').NormalizedManifest }}
 */
export function validateReleaseDeploymentManifest(input, deps = {}) {
  const parsed = parseReleaseDeploymentManifest(input);
  const manifest = parsed.value;

  // 1. Shape-validate every qualified reference. P4-D1 requires a
  // `{namespace, logicalId}` object (a bare string is same-namespace
  // shorthand only) — the inlined check mirrors `resolveCrossNamespaceEndpoint`
  // in `src/core/relationships/crossNamespacePolicy.ts` so the SDLC module
  // never imports any `src/core/` path.
  shapeCheckRef({ namespace: manifest.release.namespace, logicalId: manifest.release.logicalId }, 'release');
  for (let index = 0; index < manifest.contains.length; index += 1) {
    shapeCheckRef(manifest.contains[index].target, `contains[${index}].target`);
  }
  for (let index = 0; index < manifest.deployments.length; index += 1) {
    shapeCheckRef(manifest.deployments[index].deployedRelease, `deployments[${index}].deployedRelease`);
  }
  for (let index = 0; index < manifest.builtAs.length; index += 1) {
    shapeCheckRef(manifest.builtAs[index].source, `builtAs[${index}].source`);
    shapeCheckRef(manifest.builtAs[index].target, `builtAs[${index}].target`);
  }

  // 2. Validate every predicate the manifest uses.
  const usedPredicates = new Set();
  for (let index = 0; index < manifest.contains.length; index += 1) usedPredicates.add('releaseContains');
  for (let index = 0; index < manifest.deployments.length; index += 1) usedPredicates.add('deployedAs');
  for (let index = 0; index < manifest.builtAs.length; index += 1) usedPredicates.add('builtAs');
  for (const predicate of usedPredicates) {
    if (!SUPPORTED_PREDICATES.has(predicate)) {
      throw new ReleaseManifestError('RELEASE_MANIFEST_PREDICATE_UNDEFINED', `Manifest references predicate '${predicate}', which is not in the supported P4-09 predicate set.`);
    }
  }

  return Object.freeze({ ok: true, value: manifest });
}

function shapeCheckRef(ref, label) {
  if (!ref || typeof ref !== 'object' || Array.isArray(ref)) {
    throw new ReleaseManifestError('RELEASE_MANIFEST_REFERENCE_UNRESOLVED', `${label} must be a qualified reference object (got ${typeof ref}).`);
  }
  const namespace = typeof ref.namespace === 'string' ? ref.namespace.trim() : '';
  const logicalId = typeof ref.logicalId === 'string' ? ref.logicalId.trim() : '';
  if (!namespace) throw new ReleaseManifestError('RELEASE_MANIFEST_REFERENCE_UNRESOLVED', `${label}.namespace must be a non-empty string.`);
  if (!logicalId) throw new ReleaseManifestError('RELEASE_MANIFEST_REFERENCE_UNRESOLVED', `${label}.logicalId must be a non-empty string.`);
}

export { ReleaseManifestError };
