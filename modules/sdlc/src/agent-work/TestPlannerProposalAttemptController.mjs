/**
 * Owns one bounded test-planner proposal correction loop.
 *
 * The controller is deliberately executor-agnostic: callers provide the trusted
 * deterministic proposal validator and receive the immutable result that should be
 * returned to the model. Once a valid proposal or terminal rejection is observed,
 * later calls return that exact result without invoking validation again.
 */
export class TestPlannerProposalAttemptController {
  #maxAttempts;
  #validate;
  #terminalResult;
  #lastResult;
  #attempts = 0;
  #cleanupPromise;

  constructor({ maxAttempts = 3, validate, terminalize = terminalResult } = {}) {
    if (!Number.isInteger(maxAttempts) || maxAttempts < 1) throw new TypeError('SDLC_TEST_PLANNER_ATTEMPT_BUDGET_INVALID');
    if (typeof validate !== 'function' || typeof terminalize !== 'function') throw new TypeError('SDLC_TEST_PLANNER_ATTEMPT_CONTROLLER_CALLBACK_INVALID');
    this.#maxAttempts = maxAttempts;
    this.#validate = validate;
    this.#terminalize = terminalize;
  }

  #terminalize;

  get attempts() { return this.#attempts; }
  get maxAttempts() { return this.#maxAttempts; }
  get terminal() { return this.#terminalResult !== undefined; }
  get result() { return this.#terminalResult ?? this.#lastResult; }
  canAttempt() { return !this.terminal && this.#attempts < this.#maxAttempts; }

  cleanup(cleanupRequest) {
    if (typeof cleanupRequest !== 'function') return Promise.reject(new TypeError('SDLC_TEST_PLANNER_CLEANUP_CALLBACK_INVALID'));
    if (this.#cleanupPromise === undefined) this.#cleanupPromise = Promise.resolve().then(cleanupRequest);
    return this.#cleanupPromise;
  }

  submit(input) {
    if (this.#terminalResult !== undefined) return this.#terminalResult;
    if (this.#attempts >= this.#maxAttempts) {
      if (this.#lastResult === undefined) throw new Error('SDLC_TEST_PLANNER_ATTEMPT_BUDGET_EXHAUSTED_WITHOUT_RESULT');
      this.#terminalResult = freezeResult(this.#terminalize(this.#lastResult, this.#attempts, this.#maxAttempts));
      return this.#terminalResult;
    }
    this.#attempts += 1;
    const result = this.#validate(input, this.#attempts);
    this.#lastResult = result;
    if (isTerminalResult(result) || this.#attempts >= this.#maxAttempts) this.#terminalResult = freezeResult(this.#terminalize(result, this.#attempts, this.#maxAttempts));
    return this.#terminalResult ?? result;
  }
}

function isTerminalResult(result) { return result?.status === 'valid' || result?.retryable === false; }
function terminalResult(result) { return result?.status === 'rejected' && result?.retryable === true ? { ...result, retryable: false } : result; }
function freezeResult(result) { return Object.freeze({ ...result, ...(result?.correction ? { correction: Object.freeze({ ...result.correction }) } : {}) }); }