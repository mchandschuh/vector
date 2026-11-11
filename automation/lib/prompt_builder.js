import { readFileSync } from 'node:fs';
import { relative } from 'node:path';

/**
 * `PromptBuilder` -- builds the three plan/act-turn prompts sent to the
 * Cline SDK for one step, and extracts the machine-readable closing
 * trailer from the act turn's final text. Extracted from
 * `step_iterator.js`'s former module-level `buildPlanPrompt`/
 * `buildMemoryDumpPrompt`/`buildActPrompt`/`buildResultTrailerPattern`/
 * `extractTrailerResult` functions (which closed over `ROOT`/`RUN_LABEL`/
 * `TODO_PATH`/`SKILLS`/`CLOSING_GATES` globals) as part of the OOP
 * prefactor described in
 * `.docs/long-term-planning/automation_orchestrator_design_notes.md`.
 * Every prompt string is byte-for-byte unchanged.
 */
export class PromptBuilder {
  /**
   * @param {object} opts
   * @param {string} opts.root absolute repository root.
   * @param {string} opts.runLabel human label used in prompt text, e.g. "Phase 04".
   * @param {string} opts.todoPath absolute ledger path.
   * @param {string[]} opts.skills required-reading skill doc paths.
   * @param {string[]} opts.closingGates closing-gate commands.
   * @param {string} opts.resultTrailerTag e.g. "STEP_RESULT".
   */
  constructor({ root, runLabel, todoPath, skills, closingGates, resultTrailerTag }) {
    this.root = root;
    this.runLabel = runLabel;
    this.todoPath = todoPath;
    this.skills = skills;
    this.closingGates = closingGates;
    this.resultTrailerTag = resultTrailerTag;
  }

  buildPlanPrompt(step) {
    const stepContents = readFileSync(step.path, 'utf8');
    const skillLines = this.skills.map((s) => `${s}`).join(', ');
    return [
      `You are working in the repository at ${this.root}. This is the PLAN phase for exactly`,
      `one ${this.runLabel} implementation-ledger step. Read the full step file below, its owning`,
      `row in ${relative(this.root, this.todoPath)} (${step.id}), and every document it`,
      `cites in its "Required reading" section, plus ${skillLines}.`,
      ``,
      `Produce a concrete implementation plan for ${step.id}'s numbered delivery steps`,
      `(Design/Implementation/Tests-audit/Commit) as written in the step file. Do not`,
      `expand scope beyond what the step file and its owning ledger row specify. Do not`,
      `edit any files or run any mutating command in this turn -- planning only. End your`,
      `plan with a short, explicit statement of exactly what you will do once told to`,
      `proceed.`,
      ``,
      `--- BEGIN STEP FILE: ${step.file} ---`,
      stepContents,
      `--- END STEP FILE ---`,
    ].join('\n');
  }

  /**
   * Second turn sent on the SAME plan session, still in plan mode, after
   * the turn 1 plan completes. See the header comment in
   * `automation/step_iterator.js` for why this handoff record exists (a
   * durable, human-readable per-attempt artifact plus a natural
   * consolidation point before act-mode execution begins).
   */
  buildMemoryDumpPrompt(step) {
    return [
      `Before this conversation is handed off for execution, output a single markdown`,
      `document capturing everything you are holding in context about the ${step.id} plan.`,
      `This is a handoff record only -- do not take any action, edit any files, or run`,
      `any command in this turn.`,
      ``,
      `Include, at minimum:`,
      `- The full implementation plan you just produced (Design/Implementation/`,
      `  Tests-audit/Commit), reproduced in full, not summarized away.`,
      `- Every file, document, or ledger row you read while planning, and the specific`,
      `  facts/constraints you took from each one.`,
      `- Every assumption, constraint, or ambiguity you identified, including anything`,
      `  you are uncertain about or would want to double-check during execution.`,
      `- Any prerequisite/dependency state you observed (e.g. which other steps are`,
      `  proven vs. unproven) that execution will need to re-check before acting.`,
      `- The exact commands you intend to run during execution and in what order.`,
      ``,
      `Format it as a single markdown document with clear section headings. Do not add`,
      `commentary outside the document.`,
    ].join('\n');
  }

  buildActPrompt(step) {
    const gateLines = this.closingGates.map((g) => `\`${g}\``).join('; ');
    return [
      `The user has reviewed your plan and its markdown handoff record (both carried over`,
      `above from the prior plan-mode turns) and approved it. You are now in act mode.`,
      `Execute the approved plan for ${step.id} now, using the handoff record as your`,
      `authoritative reference for what was planned, read, and assumed.`,
      ``,
      `Do this and nothing else:`,
      `1. Refresh/create the .docs/current-task/ dossier (todo.md, notes.md, review.md)`,
      `   for this step per .cline/skills/process/SKILL.md before changing any code.`,
      `2. Implement only what ${step.id}'s numbered delivery steps require. Do not start`,
      `   work on any other step in this ledger.`,
      `3. Run the exact test/audit commands the step names, plus the repo's closing-gate`,
      `   commands (${gateLines}). Fix failures and re-run until they pass. Do not mark`,
      `   the row checked unless the required evidence tier for its priority actually`,
      `   passed fresh.`,
      `   IMPORTANT: any command that might be slow (a strict audit script, or a`,
      `   full-suite command) must be backgrounded explicitly (nohup ... > /tmp/<name>.log`,
      `   2>&1 & ; echo $? > /tmp/<name>.status after it finishes) and polled in short`,
      `   separate calls rather than run inline, since it can exceed a single tool call's`,
      `   execution window.`,
      `4. Only if evidence passed: edit the "${step.id}" row's checkbox from "- [ ]" to`,
      `   "- [x]" in ${relative(this.root, this.todoPath)} and append a dated evidence`,
      `   note under it (matching the style of existing dated evidence notes elsewhere in`,
      `   that file), update the current-task dossier statuses to proven, then make the`,
      `   scoped git commit the step's Commit instruction names, containing only the`,
      `   files that step's steps describe. If that commit message is not already`,
      `   prefixed with "${step.id}-<slug>: ", add that exact prefix yourself (this repo's`,
      `   convention is every commit for a named ledger row/step is tagged with that`,
      `   artifact's ID so 'git log --oneline' alone shows which step a commit closes).`,
      `   Do not push. Do not touch unrelated files.`,
      `5. If the step cannot be fully closed in this session (missing prerequisite, genuine`,
      `   ambiguity, or a failing check you cannot resolve), leave its checkbox unchecked,`,
      `   record the blocker and exact failing command/output in`,
      `   .docs/current-task/notes.md and in a dated note under the row in the ledger,`,
      `   commit only documentation/notes changes if any, and clearly state in your final`,
      `   response that ${step.id} is not yet closed and why.`,
      `6. End your final response with a single line exactly in the form`,
      `   "${this.resultTrailerTag}: ${step.id} <closed|blocked>" summarizing the outcome.`,
    ].join('\n');
  }

  buildResultTrailerPattern() {
    return new RegExp(`${this.resultTrailerTag}:\\s*(\\S+)\\s+(closed|blocked)`, 'i');
  }

  extractTrailerResult(text, stepId) {
    if (!text) return undefined;
    const match = this.buildResultTrailerPattern().exec(text);
    if (!match) return undefined;
    if (match[1].toUpperCase() !== stepId.toUpperCase()) return undefined;
    return match[2].toLowerCase();
  }
}
