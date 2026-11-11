/**
 * `FailureClassifier` -- classifies why a plan+act attempt did not close a
 * step, distinguishing a TECHNICAL retry (the session itself failed to run
 * to completion -- timeout, SDK/session error, or the act session never
 * even produced a result) from a SEMANTIC revision (the session ran to
 * completion but its own output says the step is not done, or it claims
 * done but the checkbox/finishReason don't back that up). This mirrors the
 * retry-vs-revision distinction in
 * `.docs/workflows/workflow/workflow_module_detailed_design.md` #12, which
 * requires exactly this distinction for correct provenance/policy
 * handling.
 *
 * A third bucket, `model-capability-suspected`, is a semantic-revision
 * subtype: the act session finished cleanly and claimed "closed" but did
 * not make the checkbox-editing tool call the step requires (e.g. it made
 * zero mutating tool calls, or the trailer is missing entirely despite a
 * clean finish). This is the observable signature a supervising session
 * should treat as "maybe this model isn't capable enough for this step",
 * rather than auto-escalating to a different model.
 *
 * Extracted from `step_iterator.js`'s former module-level `classifyFailure`
 * function (which closed over the module-level `RESULT_TRAILER_TAG`
 * constant) as part of the OOP prefactor described in
 * `.docs/long-term-planning/automation_orchestrator_design_notes.md`.
 * Behavior, return shape, and every string are unchanged.
 */
export class FailureClassifier {
  /** @param {string} resultTrailerTag e.g. "STEP_RESULT" (see PromptBuilder). */
  constructor(resultTrailerTag) {
    this.resultTrailerTag = resultTrailerTag;
  }

  classify(attemptResult, before) {
    const outputTokenLimit = attemptResult.outputTokenLimit === true
      || attemptResult.planFinishReason === 'max-tokens'
      || attemptResult.memoryDumpFinishReason === 'max-tokens'
      || attemptResult.actFinishReason === 'max-tokens'
      || /maximum output token limit|max_output_tokens|max-tokens/i.test(
        [attemptResult.error, attemptResult.planText, attemptResult.memoryDumpText, attemptResult.actText].filter(Boolean).join('\n'),
      );
    if (outputTokenLimit) {
      return {
        kind: 'technical',
        subtype: 'output-token-limit',
        reason: 'the model/provider stopped the turn at its output-token limit; retry with the next configured model-chain entry',
      };
    }
    if (attemptResult.error) {
      return { kind: 'technical', reason: `session error: ${attemptResult.error}` };
    }
    if (attemptResult.planFinishReason === 'error' || attemptResult.actFinishReason === 'error') {
      return { kind: 'technical', reason: 'a session finishReason was "error"' };
    }
    if (attemptResult.planFinishReason !== 'completed') {
      return {
        kind: 'technical',
        subtype: attemptResult.planFinishReason === 'max_iterations' ? 'plan-turn-budget-exhausted' : undefined,
        reason: `plan session finishReason was "${attemptResult.planFinishReason}", not "completed"`,
      };
    }
    if (attemptResult.actFinishReason !== 'completed') {
      // The act turn hit the agent's internal iteration limit (default ~21 in
      // this build of @cline/core, surfaced as finishReason="max_iterations")
      // before completing its work -- distinct from a crash or external
      // cancellation. Surface it as its own subtype so a supervisor can tell
      // "the model was still working but ran out of budget" apart from
      // "the SDK/provider errored out" or "we cancelled via SIGINT".
      const iterCount = attemptResult.actIterationsSoFar;
      const toolCount = attemptResult.actToolCallCount;
      const finishReason = attemptResult.actFinishReason;
      const isBudgetExhausted = finishReason === 'max_iterations';
      const isAborted = finishReason === 'aborted';
      const isMistakeLimit = finishReason === 'mistake_limit';
      return {
        kind: 'technical',
        subtype: isBudgetExhausted
          ? 'act-turn-budget-exhausted'
          : isAborted
          ? 'act-turn-aborted'
          : isMistakeLimit
          ? 'act-turn-mistake-limit'
          : 'act-turn-incomplete',
        reason:
          `act session finishReason was "${finishReason}", not "completed"` +
          (typeof iterCount === 'number' ? ` (ran ${iterCount} iteration(s)` : '') +
          (typeof toolCount === 'number' ? `, made ${toolCount} tool call(s)` : '') +
          (typeof iterCount === 'number' ? `)` : '') +
          (isBudgetExhausted
            ? ' -- the model was still working but hit the agent\'s internal iteration limit; consider a longer-turn model or a smaller scope, NOT a script fix'
            : isAborted
            ? ' -- likely cancelled (SIGINT/SIGTERM, cline.abort(), or upstream cancellation)'
            : isMistakeLimit
            ? ' -- the agent repeated the same mistake too many times'
            : ''),
      };
    }
    if ((attemptResult.actToolCallCount ?? 0) === 0) {
      return {
        kind: 'semantic',
        subtype: 'model-capability-suspected',
        reason: 'act session made zero tool calls, so it cannot have edited/committed anything regardless of what ' +
          'it claims in its final text -- the model may not be reliably invoking tools for this task/provider route',
      };
    }
    if (!attemptResult.trailerResult) {
      return {
        kind: 'semantic',
        subtype: 'model-capability-suspected',
        reason: `act session finished cleanly but produced no ${this.resultTrailerTag} trailer -- the model may not be ` +
          'reliably following the closing-format instruction for this task',
      };
    }
    if (attemptResult.trailerResult === 'blocked') {
      return { kind: 'semantic', reason: 'the agent itself reported the step as blocked (see act-text.txt for its stated reason)' };
    }
    // trailerResult === 'closed' but the checkbox did not actually flip (or was already checked before this attempt).
    if (before) {
      return { kind: 'semantic', reason: 'the row was already checked before this attempt started (unexpected -- investigate the ledger)' };
    }
    return {
      kind: 'semantic',
      subtype: 'model-capability-suspected',
      reason: 'act session claimed "closed" in its trailer but the ledger checkbox did not actually flip -- ' +
        'the model may have claimed completion without making the required edit/commit tool calls',
    };
  }
}
