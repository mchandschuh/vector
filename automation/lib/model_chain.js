/**
 * Ordered model fallback helpers for step_iterator.js.
 *
 * A chain is deliberately a configuration concern, not a provider-health
 * heuristic: callers advance it only after FailureClassifier identifies an
 * output-token-limit failure. Other failures must retain the current model so
 * a model upgrade cannot hide a real script/provider/semantic problem.
 */
export function resolveModelChain({ modelChain = [], model = null, defaultModel = null } = {}) {
  const configured = Array.isArray(modelChain)
    ? modelChain.filter((id) => typeof id === 'string' && id.trim()).map((id) => id.trim())
    : [];
  if (configured.length > 0) return configured;
  if (typeof model === 'string' && model.trim()) return [model.trim()];
  if (typeof defaultModel === 'string' && defaultModel.trim()) return [defaultModel.trim()];
  return [];
}

export function nextModelIndex(currentIndex, chain) {
  if (!Array.isArray(chain) || currentIndex >= chain.length - 1) return currentIndex;
  return currentIndex + 1;
}

export function canEscalateModel(currentIndex, chain) {
  return Array.isArray(chain) && currentIndex < chain.length - 1;
}
