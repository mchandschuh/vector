export interface ContextBundleCandidate {
  readonly logicalId: string;
  readonly logicalType: string;
  readonly rank: number;
  readonly title: string;
  readonly text: string;
  readonly includedBecause: string;
  readonly path?: readonly string[];
  readonly sourceAssertionIds: readonly string[];
}

export const CONTEXT_BUDGET_CLASSES = [
  'target-task',
  'requirements-decisions',
  'tests-evidence',
  'dependencies-impact',
  'history',
  'uncertainty',
] as const;

export type ContextBudgetClass = (typeof CONTEXT_BUDGET_CLASSES)[number];

export interface BudgetedContextBundleCandidate extends ContextBundleCandidate {
  readonly contextClass: ContextBudgetClass;
}

export interface ContextTokenBudget {
  readonly totalTokens: number;
}

export interface ContextBundleItem {
  readonly logicalId: string;
  readonly logicalType: string;
  readonly rank: number;
  readonly title: string;
  readonly includedBecause: string;
  readonly text?: string;
  readonly repeatedPathSummary?: string;
  readonly sourceAssertionIds: readonly string[];
}

export interface ContextBundle { readonly items: readonly ContextBundleItem[]; }

export interface BudgetedContextBundleItem extends ContextBundleItem {
  readonly contextClass: ContextBudgetClass;
}

export interface BudgetedContextBundle {
  readonly items: readonly BudgetedContextBundleItem[];
  readonly totalTokens: number;
  readonly usedTokens: number;
  readonly remainingTokens: number;
}

/** Pure structural compression and budgeted progressive disclosure for ranked task context. */
export class ContextBundleService {
  assemble(candidates: readonly ContextBundleCandidate[]): ContextBundle {
    return Object.freeze({ items: Object.freeze(this.deduplicate(candidates)) });
  }

  /**
   * Retains every complete summary and promotes full text only when the entire item fits.
   * Token estimates are deterministic whitespace-unit counts, not provider tokenizer counts.
   */
  assembleWithinBudget(
    candidates: readonly BudgetedContextBundleCandidate[],
    budget: ContextTokenBudget,
  ): BudgetedContextBundle {
    if (!Number.isSafeInteger(budget.totalTokens) || budget.totalTokens <= 0) {
      throw new Error('Context token budget must be a positive safe integer.');
    }
    const items = this.deduplicate(candidates, true).map((item) => Object.freeze({
      ...item,
      contextClass: contextClassFor(item.logicalId, candidates),
    }));
    const minimum = items.reduce((total, item) => total + estimateItemTokens(item), 0);
    if (minimum > budget.totalTokens) {
      throw new Error(`Context token budget ${budget.totalTokens} cannot preserve complete summaries; minimum is ${minimum}.`);
    }

    const promoted = new Set<string>();
    let usedTokens = minimum;
    const classUsage = new Map<ContextBudgetClass, number>();
    for (const contextClass of CONTEXT_BUDGET_CLASSES) classUsage.set(contextClass, 0);
    const ordered = [...items].sort(compare);
    for (const item of ordered) {
      const detailTokens = estimateTokens(item.text ?? '');
      const classLimit = Math.floor(budget.totalTokens * detailShare(item.contextClass));
      if (detailTokens <= classLimit - (classUsage.get(item.contextClass) ?? 0)
        && usedTokens + detailTokens <= budget.totalTokens) {
        promoted.add(item.logicalId);
        classUsage.set(item.contextClass, (classUsage.get(item.contextClass) ?? 0) + detailTokens);
        usedTokens += detailTokens;
      }
    }
    for (const item of ordered) {
      if (promoted.has(item.logicalId)) continue;
      const detailTokens = estimateTokens(item.text ?? '');
      if (usedTokens + detailTokens <= budget.totalTokens) {
        promoted.add(item.logicalId);
        usedTokens += detailTokens;
      }
    }

    return Object.freeze({
      items: Object.freeze(items.map((item) => Object.freeze({
        logicalId: item.logicalId,
        logicalType: item.logicalType,
        contextClass: item.contextClass,
        rank: item.rank,
        title: item.title,
        includedBecause: item.includedBecause,
        ...(promoted.has(item.logicalId) && item.text !== undefined ? { text: item.text } : {}),
        ...(item.repeatedPathSummary ? { repeatedPathSummary: item.repeatedPathSummary } : {}),
        sourceAssertionIds: item.sourceAssertionIds,
      }))),
      totalTokens: budget.totalTokens,
      usedTokens,
      remainingTokens: budget.totalTokens - usedTokens,
    });
  }

  private deduplicate(
    candidates: readonly ContextBundleCandidate[],
    retainFullText = false,
  ): readonly ContextBundleItem[] {
    const byLogicalId = new Map<string, ContextBundleCandidate[]>();
    for (const candidate of candidates) byLogicalId.set(candidate.logicalId, [...(byLogicalId.get(candidate.logicalId) ?? []), candidate]);
    const deduplicated = [...byLogicalId.values()].map((items) => [...items].sort(compare)[0]! ).sort(compare);
    const top = deduplicated[0]?.logicalId;
    return deduplicated.map((candidate) => {
      const duplicates = byLogicalId.get(candidate.logicalId) ?? [];
      const paths = [...new Set(duplicates.map((item) => item.path?.join('>')).filter((path): path is string => Boolean(path)))].sort();
      return Object.freeze({
        logicalId: candidate.logicalId, logicalType: candidate.logicalType, rank: candidate.rank,
        title: candidate.title, includedBecause: candidate.includedBecause,
        ...(retainFullText || candidate.logicalId === top ? { text: candidate.text } : {}),
        ...(paths.length > 1 ? { repeatedPathSummary: `${paths.length} paths via ${sharedIntermediary(paths)}` } : {}),
        sourceAssertionIds: Object.freeze([...new Set(duplicates.flatMap((item) => item.sourceAssertionIds))].sort()),
      });
    });
  }
}

function compare(left: Pick<ContextBundleCandidate, 'rank' | 'logicalId'>, right: Pick<ContextBundleCandidate, 'rank' | 'logicalId'>): number {
  return left.rank - right.rank || left.logicalId.localeCompare(right.logicalId);
}

function sharedIntermediary(paths: readonly string[]): string {
  const nodes = paths.map((path) => path.split('>').slice(1, -1));
  const common = nodes[0]?.filter((node) => nodes.every((path) => path.includes(node))).sort()[0];
  return common ?? 'multiple routes';
}

function contextClassFor(logicalId: string, candidates: readonly BudgetedContextBundleCandidate[]): ContextBudgetClass {
  return [...candidates].filter((candidate) => candidate.logicalId === logicalId).sort(compare)[0]!.contextClass;
}

function detailShare(contextClass: ContextBudgetClass): number {
  return {
    'target-task': 0.30,
    'requirements-decisions': 0.20,
    'tests-evidence': 0.20,
    'dependencies-impact': 0.15,
    history: 0.10,
    uncertainty: 0.05,
  }[contextClass];
}

function estimateItemTokens(item: ContextBundleItem): number {
  return estimateTokens(item.logicalId)
    + estimateTokens(item.logicalType)
    + estimateTokens(item.title)
    + estimateTokens(item.includedBecause)
    + estimateTokens(item.repeatedPathSummary ?? '')
    + item.sourceAssertionIds.reduce((total, assertionId) => total + estimateTokens(assertionId), 0);
}

function estimateTokens(text: string): number {
  const normalized = text.trim();
  return normalized === '' ? 0 : normalized.split(/\s+/u).length;
}