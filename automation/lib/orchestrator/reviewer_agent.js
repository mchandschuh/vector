import { Verdict } from './verdict.js';
import { createClineClient } from '../cline_sdk_client.js';

const VERDICT_LINE_RE = /MONITOR_VERDICT:\s*(healthy|stalled|concerning|failed)/i;
const CAUSE_LINE_RE = /MONITOR_CAUSE:\s*(\S+)/i;
const CONFIDENCE_LINE_RE = /MONITOR_CONFIDENCE:\s*(low|medium|high)/i;

/**
 * `ReviewerAgent` -- starts one short, non-interactive `@cline/sdk` session
 * per poll (`enableTools: false` -- a reviewer only ever reads text handed
 * to it in the prompt, never touches the repo) to judge a monitored task's
 * health from a condensed status snapshot + run.log delta. This is the
 * mechanism that replaces a human/agent's own continuous tight-poll loop
 * (as documented in
 * `.docs/long-term-planning/phase5_iterate_supervised_run_2026-09-11.md`,
 * which required 4h33m of continuous supervision) with a cheap, scheduled,
 * bounded-cost review call every `intervalSeconds`.
 *
 * Default reviewer model is deliberately cheap (see
 * `automation/README.md` for current pricing evidence): the reviewer's job
 * is reading text and emitting a short verdict trailer, not agentic coding
 * work, so it does not need the same model tier as the monitored task
 * itself.
 */
export class ReviewerAgent {
  /**
   * @param {object} opts
   * @param {string} opts.providerId
   * @param {string} opts.modelId
   * @param {string|null} [opts.apiKey]
   * @param {string} opts.root
   */
  constructor({ providerId, modelId, apiKey, root }) {
    this.providerId = providerId;
    this.modelId = modelId;
    this.apiKey = apiKey;
    this.root = root;
  }

  buildPrompt({ taskDescription, statusSnapshot, runLogDelta, previousVerdict }) {
    return [
      `You are a monitoring reviewer for an unattended coding-agent task. You never edit files or run`,
      `commands -- your only job is to read the evidence below and report a verdict.`,
      ``,
      `Task being monitored: ${taskDescription}`,
      ``,
      `IMPORTANT CAVEAT: the task's own token counter only updates on "usage" events, which fire less`,
      `often than per-iteration heartbeat events. A frozen token count across a few polls does NOT by`,
      `itself mean the task has stalled -- check whether run.log shows new iteration/tool-call lines`,
      `since the last poll before concluding it is stalled.`,
      ``,
      `Distinguish these causes if evidence supports one clearly:`,
      `- healthy: normal progress (new iterations/tool calls since the last poll).`,
      `- stalled: no meaningful new activity for a while, and no clear failure signal either.`,
      `- model_insufficient: a REPEATING pattern (the same test failing across iterations, the same`,
      `  tool error recurring) suggesting the model is stuck, not merely slow or still working.`,
      `- concerning: something looks off but you are not confident which of the above applies.`,
      ``,
      previousVerdict ? `Previous verdict: ${previousVerdict.cause} (${previousVerdict.reason})` : `This is the first review of this task.`,
      ``,
      `--- STATUS SNAPSHOT (JSON) ---`,
      JSON.stringify(statusSnapshot, null, 2),
      ``,
      `--- RUN.LOG DELTA SINCE LAST POLL ---`,
      runLogDelta || '(no new lines since last poll)',
      ``,
      `End your response with exactly these three lines (in this order):`,
      `MONITOR_VERDICT: <healthy|stalled|concerning|failed>`,
      `MONITOR_CAUSE: <healthy|stalled|model_insufficient|concerning>`,
      `MONITOR_CONFIDENCE: <low|medium|high>`,
    ].join('\n');
  }

  /**
   * @param {import('@cline/sdk')} sdk the loaded @cline/sdk module.
   * @param {object} evidence see buildPrompt().
   * @returns {Promise<{ verdict: Verdict, tokensThisReview: object, rawText: string }>}
   */
  async review(sdk, evidence) {
    const cline = await createClineClient(sdk, { clientName: 'orchestrator-reviewer', backendMode: 'local' });
    let tokensThisReview = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, costUsd: 0 };
    const unsubscribe = cline.subscribe((event) => {
      const inner = event?.payload?.event;
      if (event?.type === 'agent_event' && inner?.type === 'usage') {
        tokensThisReview.input += inner.inputTokens ?? 0;
        tokensThisReview.output += inner.outputTokens ?? 0;
        if (typeof inner.cost === 'number') tokensThisReview.costUsd += inner.cost;
      }
    });
    try {
      const result = await cline.start({
        prompt: this.buildPrompt(evidence),
        config: {
          providerId: this.providerId,
          modelId: this.modelId,
          apiKey: this.apiKey,
          systemPrompt: 'You are a monitoring reviewer. You never edit files or run commands.',
          cwd: this.root,
          workspaceRoot: this.root,
          enableTools: false,
          enableSpawnAgent: false,
          enableAgentTeams: false,
          mode: 'act',
        },
        interactive: false,
      });
      const text = result.result?.text ?? '';
      const verdict = this.parseVerdict(text);
      return { verdict, tokensThisReview, rawText: text };
    } finally {
      unsubscribe?.();
      await cline.dispose?.('reviewer session finished').catch(() => {});
    }
  }

  parseVerdict(text) {
    const bucketMatch = VERDICT_LINE_RE.exec(text);
    const causeMatch = CAUSE_LINE_RE.exec(text);
    const confidenceMatch = CONFIDENCE_LINE_RE.exec(text);
    if (!bucketMatch) {
      return new Verdict({
        cause: 'concerning', confidence: 'low',
        reason: 'Reviewer session did not emit a parseable MONITOR_VERDICT trailer.',
      });
    }
    const bucket = bucketMatch[1].toLowerCase();
    // Map a bucket-only response to its simplest same-named cause when the
    // reviewer didn't also give a distinct MONITOR_CAUSE (e.g. "healthy"/"stalled").
    const cause = causeMatch ? causeMatch[1].toLowerCase() : bucket === 'failed' ? 'model_insufficient' : bucket;
    const confidence = confidenceMatch ? confidenceMatch[1].toLowerCase() : 'medium';
    // Strip the machine-readable MONITOR_* trailer lines from the
    // human-readable reason so review-NN.json's `reason` field reads as
    // prose, not prose-plus-its-own-parsed-trailer.
    const reasonOnly = text.replace(VERDICT_LINE_RE, '').replace(CAUSE_LINE_RE, '').replace(CONFIDENCE_LINE_RE, '').trim().slice(0, 500);
    try {
      return new Verdict({ cause, confidence, reason: reasonOnly || text.slice(0, 500) });
    } catch {
      return new Verdict({ cause: 'concerning', confidence: 'low', reason: `Reviewer emitted an unrecognized cause "${cause}".` });
    }
  }
}
