import { readFileSync } from 'node:fs';

/** Escapes a string for literal use inside a RegExp. */
export function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * `Ledger` -- read-only observer of one implementation-ledger checklist
 * file (`todo.md`). Extracted from `step_iterator.js`'s former
 * module-level `isRowChecked()` (which closed over `TODO_PATH`/
 * `CHECKBOX_TEMPLATE` globals) as part of the OOP prefactor described in
 * `.docs/long-term-planning/automation_orchestrator_design_notes.md`.
 *
 * The script never edits the ledger file itself except via the agent's own
 * tool calls inside the act session; this class only observes checkbox
 * state before/after each step to decide whether to continue, retry, skip,
 * or abort -- it has no write methods by design.
 */
export class Ledger {
  /**
   * @param {string} todoPath absolute path to the ledger checklist file.
   * @param {string} checkboxTemplate template with a `{id}` placeholder,
   *   e.g. `"^- \\[x\\] \\*\\*{id}\\b"`.
   */
  constructor(todoPath, checkboxTemplate) {
    this.todoPath = todoPath;
    this.checkboxTemplate = checkboxTemplate;
  }

  /** Reads the ledger fresh (never cached) and checks whether the configured checkbox pattern matches for this id. */
  isRowChecked(stepId) {
    const text = readFileSync(this.todoPath, 'utf8');
    const patternSource = this.checkboxTemplate.replace('{id}', escapeRegExp(stepId));
    const pattern = new RegExp(patternSource, 'm');
    return pattern.test(text);
  }

  /** Reads the concise description from a standard bold checklist heading. */
  describeRow(stepId) {
    const text = readFileSync(this.todoPath, 'utf8');
    const escaped = escapeRegExp(stepId);
    const match = text.match(new RegExp(`^- \\[ ?[xX]? ?\\] \\*\\*${escaped}(?:\\s*\\|\\s*[^—\\n]*—\\s*)?\\s*(.+?)\\*\\*`, 'm'));
    return match?.[1]?.trim() || null;
  }
}
