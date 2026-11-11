import * as fs from 'node:fs';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// Feature-detect Node's built-in fs.globSync (added Node 22+; this repo's
// package.json declares engines: >=18.0.0, so it may be absent). When
// present it is used for --steps-glob; otherwise globFallback() below
// provides a minimal `*`/`**` matcher with no new runtime dependency.
const fsGlobSync = typeof fs.globSync === 'function' ? fs.globSync : undefined;

/**
 * Minimal dependency-free glob resolver supporting `*` (any chars except
 * path separator) and `**` (any depth, including zero) segments, plus a
 * literal directory prefix before the first wildcard. Sufficient for every
 * documented use case (a single directory's *.md files, a phases-star
 * steps directory's *.md files, or a doubly-nested modules-star steps-star
 * directory's markdown files) without adding a new runtime dependency.
 * Node's built-in `fs.globSync` (available from Node 22+; this repo's
 * `package.json` declares `engines: >=18.0.0`) is used when present, since
 * it is more complete (bracket classes, brace expansion); this hand-rolled
 * fallback keeps the script working on older supported Node versions.
 *
 * Extracted from `step_iterator.js`'s former module-level `globFiles`/
 * `globFallback` functions (closed over the module-level `ROOT` constant)
 * as part of the OOP prefactor described in
 * `.docs/long-term-planning/automation_orchestrator_design_notes.md`.
 */
export class GlobResolver {
  /** @param {string} root absolute repository root, used to resolve a relative pattern. */
  constructor(root) {
    this.root = root;
  }

  resolve(pattern) {
    const absolute = pattern.startsWith('/') ? pattern : join(this.root, pattern);
    if (typeof fsGlobSync === 'function') {
      try {
        return fsGlobSync(absolute).sort();
      } catch {
        // Fall through to the hand-rolled matcher if the built-in rejects
        // this pattern for any reason (e.g. an unsupported brace form).
      }
    }
    return globFallback(absolute).sort();
  }
}

function globFallback(absolutePattern) {
  const segments = absolutePattern.split('/').filter((s) => s.length > 0);
  const results = [];
  function walk(dir, segIndex) {
    if (segIndex >= segments.length) return;
    const seg = segments[segIndex];
    const isLast = segIndex === segments.length - 1;
    if (seg === '**') {
      // Zero-depth match: continue with the next segment at this dir too.
      walk(dir, segIndex + 1);
      let entries;
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (entry.isDirectory()) walk(join(dir, entry.name), segIndex); // stay on `**`, descend
      }
      return;
    }
    const isWildcardSeg = seg.includes('*') || seg.includes('?');
    if (!isWildcardSeg) {
      const next = join(dir, seg);
      if (!existsSync(next)) return;
      if (isLast) {
        results.push(next);
      } else {
        walk(next, segIndex + 1);
      }
      return;
    }
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    const re = new RegExp(`^${seg.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`);
    for (const entry of entries) {
      if (!re.test(entry.name)) continue;
      if (isLast) {
        if (entry.isFile()) results.push(join(dir, entry.name));
      } else if (entry.isDirectory()) {
        walk(join(dir, entry.name), segIndex + 1);
      }
    }
  }
  walk('/', 0);
  return results;
}

/**
 * `StepDiscovery` -- finds every step file matching an id-capture pattern,
 * either directly under a directory or via a glob (supporting `**`/`*` for
 * scanning multiple phase/module directories at once). Sorts by NUMERIC
 * step order (P4-01, P4-02, ..., P4-13), not lexical order (which would put
 * P4-10 before P4-2 if that ever existed), extracted generically from the
 * trailing digits of the captured id rather than a hardcoded prefix.
 *
 * Every discovered step's id must share one common alphabetic prefix (the
 * non-digit portion before the final run of digits); a mixed-prefix
 * directory fails closed with a clear message (via the injected `fail`
 * callback) rather than silently treating unrelated prefixes as the same
 * sequence -- this is also what lets `--only`/`--start-at` accept a bare
 * numeric shorthand like "07".
 *
 * Extracted from `step_iterator.js`'s former module-level `discoverSteps`/
 * `normalizeStepId`/`applyStartAt`/`applyOnly` functions (which closed over
 * `STEPS_DIR`/`STEPS_GLOB`/`ID_PATTERN` globals) as part of the OOP
 * prefactor described in
 * `.docs/long-term-planning/automation_orchestrator_design_notes.md`.
 */
export class StepDiscovery {
  /**
   * @param {object} opts
   * @param {string|null} opts.stepsDir
   * @param {string|null} opts.stepsGlob
   * @param {RegExp} opts.idPattern
   * @param {GlobResolver} opts.globResolver
   * @param {(message: string, code?: number) => never} opts.fail
   */
  constructor({ stepsDir, stepsGlob, idPattern, globResolver, fail }) {
    this.stepsDir = stepsDir;
    this.stepsGlob = stepsGlob;
    this.idPattern = idPattern;
    this.globResolver = globResolver;
    this.fail = fail;
  }

  discover() {
    const files = this.stepsGlob
      ? this.globResolver.resolve(this.stepsGlob)
      : readdirSync(this.stepsDir, { withFileTypes: true })
        .filter((e) => e.isFile() && e.name.endsWith('.md'))
        .map((e) => join(this.stepsDir, e.name));

    const candidates = files
      .filter((path) => this.idPattern.test(path.split(/[\\/]+/).pop()))
      .map((path) => {
        const file = path.split(/[\\/]+/).pop();
        const match = file.match(this.idPattern);
        const id = match[1];
        const digitsMatch = id.match(/(\d+)$/);
        const num = digitsMatch ? Number.parseInt(digitsMatch[1], 10) : 0;
        const prefix = digitsMatch ? id.slice(0, id.length - digitsMatch[1].length) : id;
        return { id, file, path, num, prefix };
      });

    const prefixes = new Set(candidates.map((c) => c.prefix));
    if (prefixes.size > 1) {
      this.fail(`Discovered step ids share no common prefix (found: ${[...prefixes].join(', ')}). ` +
        `Refine --steps-dir/--steps-glob or --id-pattern so exactly one step-family is targeted per run.`);
    }

    candidates.sort((x, y) => x.num - y.num);
    return candidates;
  }

  /**
   * Accepts a full id ("P4-01"), a case-insensitive variant ("p4-01"), or a
   * bare numeric shorthand ("07"/"7") and normalizes it against the
   * discovered steps' common prefix.
   */
  normalizeStepId(raw, knownSteps) {
    const trimmed = raw.trim().toUpperCase();
    const exact = knownSteps.find((s) => s.id.toUpperCase() === trimmed);
    if (exact) return exact.id;
    const digitsOnly = trimmed.match(/^(\d+)$/);
    if (digitsOnly && knownSteps.length > 0) {
      const num = Number.parseInt(digitsOnly[1], 10);
      const match = knownSteps.find((s) => s.num === num);
      if (match) return match.id;
    }
    this.fail(`Could not resolve step id "${raw}" against discovered steps: ${knownSteps.map((s) => s.id).join(', ') || '(none)'}.`);
  }

  /**
   * Drops every step strictly before `startAtId` in step order. Used so a
   * run can be pointed at, e.g., the 7th step without re-touching earlier
   * steps that are already proven -- truncates by position in the step
   * sequence, independent of each step's current checkbox state.
   */
  applyStartAt(steps, startAtId) {
    if (!startAtId) return steps;
    const normalized = this.normalizeStepId(startAtId, steps);
    const idx = steps.findIndex((s) => s.id === normalized);
    if (idx === -1) {
      this.fail(`--start-at ${startAtId} does not match any known step. Known steps: ${steps.map((s) => s.id).join(', ')}`);
    }
    return steps.slice(idx);
  }

  applyOnly(steps, onlyRaw) {
    if (!onlyRaw) return steps;
    const wanted = new Set(onlyRaw.split(',').map((s) => this.normalizeStepId(s, steps)));
    const filtered = steps.filter((s) => wanted.has(s.id));
    const missing = [...wanted].filter((id) => !steps.some((s) => s.id === id));
    if (missing.length > 0) {
      this.fail(`--only referenced step(s) not found (after --start-at filtering, if any): ${missing.join(', ')}`);
    }
    return filtered;
  }
}
