export type DependencySide = 'source' | 'target';
export interface DependencySelectors { readonly source?: readonly string[]; readonly target?: readonly string[]; }
export interface DependencyDiff { readonly source: readonly string[]; readonly target: readonly string[]; readonly dependencyAffected: boolean; }
const pointer = (value: string): string => { if (value === '') return value; if (!value.startsWith('/') || /~(?![01])/u.test(value) || /[?*()[\]{};$`]/u.test(value)) throw new Error(`Invalid JSON Pointer: ${value}`); return value; };
export function normalizeDependencySelectors(selectors: DependencySelectors): DependencySelectors {
  if (!selectors || typeof selectors !== 'object' || Array.isArray(selectors)) throw new Error('Dependency selectors must be an object.');
  if (Object.keys(selectors).some((key) => key !== 'source' && key !== 'target')) throw new Error('Dependency selectors permit only source and target.');
  const normalize = (items: readonly string[] | undefined): readonly string[] | undefined => {
    if (items === undefined) return undefined;
    if (!Array.isArray(items) || !items.every((item) => typeof item === 'string')) throw new Error('Dependency selectors must be arrays of JSON Pointers.');
    const normalized = [...new Set(items.map(pointer))].sort();
    if (normalized.length !== items.length) throw new Error('Dependency selectors must be unique.');
    return normalized;
  };
  const source = normalize(selectors.source); const target = normalize(selectors.target);
  return { ...(source === undefined ? {} : { source }), ...(target === undefined ? {} : { target }) };
}
function valueAt(document: unknown, path: string): unknown { if (path === '') return document; return path.slice(1).split('/').reduce<unknown>((current, token) => current !== null && typeof current === 'object' ? (current as Record<string, unknown>)[token.replace(/~1/gu, '/').replace(/~0/gu, '~')] : undefined, document); }
function changed(before: unknown, after: unknown, selectors: readonly string[] | undefined): readonly string[] { if (selectors === undefined) return ['']; return selectors.filter((selector) => JSON.stringify(valueAt(before, selector)) !== JSON.stringify(valueAt(after, selector))); }
export function diffDependencies(input: { readonly source: { readonly before: unknown; readonly after: unknown }; readonly target: { readonly before: unknown; readonly after: unknown }; readonly selectors: DependencySelectors }): DependencyDiff { const selectors=normalizeDependencySelectors(input.selectors); const source=changed(input.source.before,input.source.after,selectors.source); const target=changed(input.target.before,input.target.after,selectors.target); return { source, target, dependencyAffected: source.length > 0 || target.length > 0 }; }
