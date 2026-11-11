/**
 * `TokenTotals` -- a running token/cost accumulator shared by the whole-run
 * total (`runTotals` in `step_iterator.js`'s `main()`) and each step's own
 * total (`stepTokens`). Extracted from `step_iterator.js`'s former
 * `freshTokenTotal()`/`addTokens()` module-level functions as part of the
 * OOP prefactor described in
 * `.docs/long-term-planning/automation_orchestrator_design_notes.md` --
 * behavior is unchanged; this is purely a seam so the accumulation logic is
 * independently testable and reusable (e.g. by a future orchestrator
 * summarizing cost across multiple monitored tasks).
 *
 * Instances serialize cleanly via `JSON.stringify` (own enumerable
 * properties only), matching the exact `{ input, output, cacheRead,
 * cacheWrite, costUsd, sessionsCompleted }` shape every existing
 * `status.json`/`summary.json`/`<step>.status.json` consumer already
 * expects -- no output-file schema change.
 */
export class TokenTotals {
  constructor() {
    this.input = 0;
    this.output = 0;
    this.cacheRead = 0;
    this.cacheWrite = 0;
    this.costUsd = 0;
    this.sessionsCompleted = 0;
  }

  /**
   * Adds one attempt's `tokensThisAttempt` (see `ActivityState`) into this
   * running total. `sessionsCompleted` counts attempts, not plan/act
   * sessions individually -- one call happens per finished attempt.
   */
  add(tokens) {
    if (!tokens) return this;
    this.input += tokens.input ?? 0;
    this.output += tokens.output ?? 0;
    this.cacheRead += tokens.cacheRead ?? 0;
    this.cacheWrite += tokens.cacheWrite ?? 0;
    this.costUsd += tokens.costUsd ?? 0;
    this.sessionsCompleted += 1;
    return this;
  }
}
