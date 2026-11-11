#!/usr/bin/env node
/**
 * Iterates the `cline` CLI against the Phase 03 implementation ledger
 * (`.docs/workflows/sdlc/phases/03/todo.md`) until every blocking/required
 * row is checked off, or a bound (max iterations / stall detection) trips.
 *
 * Each iteration spawns exactly one bounded `cline` session targeting the
 * next unchecked `P3-*` row. The script never edits the todo file itself;
 * it only observes checkbox state before/after each session to decide
 * whether to continue, stop (done), or abort (stalled / budget exhausted).
 *
 * Usage:
 *   node scripts/phase3_iterate.js [options]
 *
 * Options:
 *   --max-iterations <n>     Maximum cline sessions to run (default: 20)
 *   --iteration-timeout <s>  Per-session timeout in seconds, 0 = no timeout (default: 0)
 *   --thinking <level>       Forwarded to `cline --thinking` (none|low|medium|high|xhigh)
 *   --model <model-id>       Forwarded to `cline --model`
 *   --stall-limit <n>        Consecutive no-progress iterations before aborting (default: 2)
 *   --dry-run                Print the plan/prompt without invoking `cline`
 *   -h, --help                Show this help
 */
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TODO_PATH = join(ROOT, '.docs', 'workflows', 'sdlc', 'phases', '03', 'todo.md');
const LOG_DIR = join(ROOT, 'scripts', '.phase3-logs');
const ISOLATED_DATA_DIR = join(LOG_DIR, 'cline-data');
const SOURCE_CLINE_CONFIG_DIR = join(homedir(), '.cline');
const UNCHECKED_PATTERN = /^- \[ \] \*\*(P3-[\w-]+)/gm;

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  printHelp();
  process.exit(0);
}

async function main() {
  if (!existsSync(TODO_PATH)) fail(`Phase 03 todo ledger not found at ${TODO_PATH}`);
  mkdirSync(LOG_DIR, { recursive: true });
  prepareIsolatedClineDataDir();

  let remaining = getRemainingItems();
  console.log(`Phase 03 ledger: ${TODO_PATH}`);
  console.log(`Remaining items at start: ${remaining.length}${remaining.length ? ` (${remaining.join(', ')})` : ''}`);

  if (remaining.length === 0) {
    console.log('Phase 3 is already complete: no unchecked P3-* rows found.');
    writeSummary({ status: 'already-complete', iterations: 0, remaining: [] });
    process.exit(0);
  }

  if (args.dryRun) {
    const nextId = remaining[0];
    console.log(`\n--dry-run: would target ${nextId} next. Prompt that would be sent:\n`);
    console.log(buildPrompt(nextId, remaining));
    process.exit(0);
  }

  // Per-target stall counts. Items in this ledger can have real dependency
  // ordering (e.g. a closing gate item like P3-28 that textually precedes the
  // phase-gate prerequisites it depends on), so a single stalled item must not
  // abort the whole run: rotate to the next eligible remaining item instead,
  // and only abort once every remaining item has exhausted its stall budget.
  const stallCounts = new Map();
  const iterations = [];

  for (let i = 1; i <= args.maxIterations; i++) {
    remaining = getRemainingItems();
    if (remaining.length === 0) break;

    const nextId = selectTarget(remaining, stallCounts, args.stallLimit);
    if (nextId === null) {
      writeSummary({ status: 'stalled', iterations, remaining, stalledOn: remaining.join(', ') });
      fail(`Aborting: every remaining item (${remaining.join(', ')}) has exhausted its stall budget (${args.stallLimit}) with no checkbox progress. See ${LOG_DIR} for session logs.`, 2);
    }

    const before = remaining.length;
    console.log(`\n${'='.repeat(100)}\nIteration ${i}/${args.maxIterations} :: targeting ${nextId} (${before} item(s) remaining)\n${'='.repeat(100)}`);

    const prompt = buildPrompt(nextId, remaining);
    const result = await runCline(prompt, i);
    const after = getRemainingItems().length;
    const progressed = after < before;

    iterations.push({
      iteration: i,
      targetId: nextId,
      remainingBefore: before,
      remainingAfter: after,
      progressed,
      finishReason: result.finishReason,
      exitCode: result.exitCode,
      logFile: result.logFile,
    });

    console.log(`Iteration ${i} finished: finishReason=${result.finishReason ?? 'unknown'}, exitCode=${result.exitCode}, remaining ${before} -> ${after}.`);

    if (!progressed) {
      const count = (stallCounts.get(nextId) ?? 0) + 1;
      stallCounts.set(nextId, count);
      console.warn(`No checkbox progress on ${nextId} (stall ${count}/${args.stallLimit} for this item).`);
    } else {
      // Any checkbox progress can unblock previously stalled items (e.g. a
      // phase-gate closing makes a dependent quality-gate item eligible), so
      // clear all stall counters rather than just the item that progressed.
      stallCounts.clear();
    }
  }

  const finalRemaining = getRemainingItems();
  if (finalRemaining.length === 0) {
    console.log(`\nPhase 3 complete after ${iterations.length} iteration(s).`);
    writeSummary({ status: 'complete', iterations, remaining: [] });
    process.exit(0);
  }

  console.error(`\nExhausted ${args.maxIterations} iteration(s) with ${finalRemaining.length} item(s) still remaining: ${finalRemaining.join(', ')}.`);
  writeSummary({ status: 'budget-exhausted', iterations, remaining: finalRemaining });
  process.exit(1);
}

function getRemainingItems() {
  const text = readFileSync(TODO_PATH, 'utf8');
  const ids = [];
  for (const match of text.matchAll(UNCHECKED_PATTERN)) ids.push(match[1]);
  return ids;
}

/**
 * Picks the next item to target: the first remaining item that has not yet
 * exhausted its own stall budget. This lets the loop rotate past an item that
 * is blocked on an unmet dependency (e.g. a closing-gate item listed before
 * the phase-gate rows it actually depends on) instead of retrying it futilely
 * until the whole run aborts. Returns null only when every remaining item has
 * exhausted its stall budget.
 */
function selectTarget(remainingIds, stallCounts, stallLimit) {
  for (const id of remainingIds) {
    if ((stallCounts.get(id) ?? 0) < stallLimit) return id;
  }
  return null;
}

/**
 * `cline`'s default data directory (~/.cline/data) is shared, live, mutable
 * state: every spawned `cline` process reads the current `mode` ("plan" vs
 * "act") from globalState.json at start, and any interactive session (e.g.
 * the one driving this very orchestration) can flip that shared key between
 * iterations. A spawned session that reads "plan" refuses to write files or
 * commit even with `--auto-approve true`, silently producing zero progress.
 *
 * To make iterations deterministic and immune to that race, every spawned
 * session in this script uses an isolated `--data-dir` seeded once with:
 *   - copied `secrets.json` / `settings/` from the real ~/.cline config, so
 *     auth and provider settings still work, and
 *   - a `globalState.json` that pins `mode: "act"` and disables
 *     `strictPlanModeEnabled`, independent of whatever mode any other
 *     `cline` session (interactive or scripted) is currently in.
 */
function prepareIsolatedClineDataDir() {
  if (existsSync(ISOLATED_DATA_DIR)) rmSync(ISOLATED_DATA_DIR, { recursive: true, force: true });
  mkdirSync(ISOLATED_DATA_DIR, { recursive: true });

  const sourceSecrets = join(SOURCE_CLINE_CONFIG_DIR, 'data', 'secrets.json');
  const sourceSettings = join(SOURCE_CLINE_CONFIG_DIR, 'data', 'settings');
  if (existsSync(sourceSecrets)) cpSync(sourceSecrets, join(ISOLATED_DATA_DIR, 'secrets.json'));
  if (existsSync(sourceSettings)) cpSync(sourceSettings, join(ISOLATED_DATA_DIR, 'settings'), { recursive: true });

  let baseState = {};
  const sourceGlobalState = join(SOURCE_CLINE_CONFIG_DIR, 'data', 'globalState.json');
  if (existsSync(sourceGlobalState)) {
    try { baseState = JSON.parse(readFileSync(sourceGlobalState, 'utf8')); } catch { baseState = {}; }
  }
  const isolatedState = { ...baseState, mode: 'act', strictPlanModeEnabled: false };
  writeFileSync(join(ISOLATED_DATA_DIR, 'globalState.json'), JSON.stringify(isolatedState, null, 2), 'utf8');

  console.log(`Isolated cline data dir prepared at ${ISOLATED_DATA_DIR} (mode forced to 'act').`);
}

function buildPrompt(nextId, remainingIds) {
  return [
    `You are working in the repository at ${ROOT}. Apply the mandatory "process" skill`,
    `(.docs/current-task/todo.md, notes.md, review.md dossier discipline: status values`,
    `planned/implemented-unproven/proven/blocked/deferred; every completion claim needs`,
    `named passing evidence) to close exactly one Phase 03 implementation-ledger item.`,
    ``,
    `Ledger file: .docs/workflows/sdlc/phases/03/todo.md`,
    `Target item: ${nextId}`,
    `Remaining unchecked items in the ledger right now, in order: ${remainingIds.join(', ')}.`,
    ``,
    `Do this and nothing else:`,
    `1. Open .docs/workflows/sdlc/phases/03/todo.md and read the full "${nextId}" row,`,
    `   including its Description and its numbered Design/Implementation/Tests-audit/Commit`,
    `   steps and any prior dated evidence notes already under that row.`,
    `2. Refresh/create the .docs/current-task/ dossier (todo.md, notes.md, review.md) to`,
    `   track this specific item per the process skill before changing any code.`,
    `3. Reconcile the row's cited design documents (decisions.md, interfaces.md,`,
    `   commands.md, examples.md, test-plan.md, audit-matrix.md as referenced) with the`,
    `   current source, then implement only what that row's numbered steps require.`,
    `   Do not start work on any other P3-* row.`,
    `4. Run the exact test/audit commands the row names, plus the repo's closing gate`,
    `   commands (npm run typecheck; npm run lint; git diff --check; npm run`,
    `   check:audit-manifest; and npm run check:audit-matrix-coverage if the row touches`,
    `   audit coverage). Fix failures and re-run until they pass. Do not mark the row`,
    `   checked unless the required evidence tier for its priority actually passed fresh.`,
    `   IMPORTANT: many strict temporal/audit commands in this repo take well over 60-100`,
    `   seconds against the real PostgreSQL container, which exceeds your run_commands`,
    `   tool's own execution window and will get the command killed mid-run before it`,
    `   produces a result. For any command that might be slow (any \`npm run audit:*\`,`,
    `   \`node scripts/test/*.js --strict\`, or full test-suite command), background it`,
    `   explicitly instead of running it inline: redirect stdout/stderr to a temp file,`,
    `   run it with nohup and \`&\` (and \`disown\` if available) inside one run_commands`,
    `   call, capture its PID and record the exit code to a sentinel file (e.g.`,
    `   \`... > /tmp/<name>.log 2>&1; echo $? > /tmp/<name>.status &\`), then poll in`,
    `   short separate run_commands calls (check the sentinel file / \`ps\`, sleep a few`,
    `   seconds, repeat) until the sentinel file appears, and only then read the full log`,
    `   and treat the recorded exit code as the real result. Never conclude a command`,
    `   failed or produced no output merely because your own tool call returned before`,
    `   the backgrounded process finished.`,
    `   Any command that shells out to the 'vector' CLI (including every`,
    `   scripts/test/*.js audit and the full-suite runner) requires the complete`,
    `   VDB_DB_* environment mapping, not a partial subset: VDB_DB_HOST (e.g.`,
    `   127.0.0.1 or localhost), VDB_DB_PORT, VDB_DB_NAME, VDB_DB_USER, and`,
    `   VDB_DB_PASSWORD, derived from this repo's .env (VDB_POSTGRES_PORT,`,
    `   VDB_TEST_DATABASE, VDB_POSTGRES_USER, VDB_POSTGRES_PASSWORD). Omitting`,
    `   VDB_DB_HOST while setting only the others silently causes the CLI's env`,
    `   config loader to skip the whole VDB_DB_* block and fall back to unrelated`,
    `   default connection settings, which then makes every 'vector' subcommand`,
    `   fail with an opaque INTERNAL_ERROR that looks like a product bug but is`,
    `   actually just a missing environment variable. Always export all five`,
    `   VDB_DB_* variables together before running any audit or CLI-shelling test.`,
    `   Also note that some npm audit scripts already bake \`--strict\` into their`,
    `   package.json definition; check the script body before appending your own`,
    `   \`-- --strict\`, since a duplicated flag can be harmless but wastes a step`,
    `   if it triggers unexpected argument-parsing behavior.`,
    `5. Only if evidence passed: edit the "${nextId}" row's checkbox from "- [ ]" to`,
    `   "- [x]" in .docs/workflows/sdlc/phases/03/todo.md and append a dated evidence note`,
    `   under it (matching the style of existing dated evidence notes elsewhere in that`,
    `   file), update the current-task dossier statuses to proven, then make the scoped`,
    `   git commit the row's Commit step names, containing only the files that row's steps`,
    `   describe (implementation, tests, audit wiring, and the ledger/dossier updates).`,
    `   Do not push. Do not touch unrelated files.`,
    `6. If the row cannot be fully closed in this session (missing prerequisite, genuine`,
    `   ambiguity, or a failing check you cannot resolve), leave its checkbox unchecked,`,
    `   record the blocker and exact failing command/output in .docs/current-task/notes.md`,
    `   and in a dated note under the row in the ledger, commit only documentation/notes`,
    `   changes if any, and clearly state in your final response that ${nextId} is not yet`,
    `   closed and why.`,
    `7. End your final response with a single line exactly in the form`,
    `   "PHASE3_ITEM_RESULT: ${nextId} <closed|blocked>" summarizing the outcome.`,
  ].join('\n');
}


function runCline(prompt, iterationNumber) {
  return new Promise((resolve, reject) => {
    // IMPORTANT: `-p` is Commander's short flag for `--plan` (a boolean that forces
    // plan mode), NOT a "pass the prompt" option, despite how natural `-p "<prompt>"`
    // looks. The prompt must be passed as the bare trailing positional argument. Passing
    // it via `-p` silently starts every session in plan mode regardless of --data-dir's
    // globalState.json contents, causing 100% of sessions to only plan and never edit
    // files or commit. See docs/long-term-planning/cline_cli_automation_lessons.md.
    const cliArgs = ['--json', '--auto-approve', 'true', '--data-dir', ISOLATED_DATA_DIR];
    if (args.thinking) cliArgs.push('--thinking', args.thinking);
    if (args.model) cliArgs.push('--model', args.model);
    if (args.iterationTimeout > 0) cliArgs.push('--timeout', String(args.iterationTimeout));
    cliArgs.push('-c', ROOT);
    cliArgs.push(prompt);

    const logFile = join(LOG_DIR, `iteration-${String(iterationNumber).padStart(3, '0')}.jsonl`);
    const logChunks = [];
    let finishReason;

    console.log(`Spawning: cline ${cliArgs.filter((a) => a !== prompt).join(' ')} "<prompt omitted, see log>"`);
    console.log(`Session log: ${logFile}`);

    const child = spawn('cline', cliArgs, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });

    let stdoutBuffer = '';
    child.stdout.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      logChunks.push(text);
      stdoutBuffer += text;
      let newlineIndex;
      while ((newlineIndex = stdoutBuffer.indexOf('\n')) >= 0) {
        const line = stdoutBuffer.slice(0, newlineIndex);
        stdoutBuffer = stdoutBuffer.slice(newlineIndex + 1);
        const parsed = tryParseJsonLine(line);
        if (parsed?.type === 'run_result') finishReason = parsed.finishReason;
        if (parsed?.type === 'agent_event' && parsed.event?.type === 'done') finishReason = finishReason ?? parsed.event.reason;
        console.log(summarizeLine(parsed, line));
      }
    });
    child.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      logChunks.push(text);
      process.stderr.write(text);
    });

    child.on('error', (error) => {
      writeFileSync(logFile, logChunks.join(''), 'utf8');
      reject(new Error(`Failed to spawn 'cline': ${error.message}. Is it installed and on PATH?`));
    });

    child.on('close', (exitCode) => {
      writeFileSync(logFile, logChunks.join(''), 'utf8');
      resolve({ exitCode, finishReason, logFile });
    });
  });
}

function tryParseJsonLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return null;
  try { return JSON.parse(trimmed); } catch { return null; }
}

function summarizeLine(parsed, rawLine) {
  if (!parsed) return rawLine;
  if (parsed.type === 'agent_event' && parsed.event?.type === 'content_end' && parsed.event.contentType === 'text') {
    return `[text] ${parsed.event.text}`;
  }
  if (parsed.type === 'agent_event' && parsed.event?.type === 'tool_call') {
    return `[tool] ${parsed.event.name ?? JSON.stringify(parsed.event)}`;
  }
  if (parsed.type === 'run_result') {
    return `[run_result] finishReason=${parsed.finishReason} iterations=${parsed.iterations} cost=${parsed.usage?.totalCost ?? parsed.aggregateUsage?.totalCost ?? 'n/a'}`;
  }
  if (parsed.type === 'hook_event') {
    return `[hook] ${parsed.hookEventName}`;
  }
  return rawLine;
}

function writeSummary(summary) {
  const summaryPath = join(LOG_DIR, 'summary.json');
  writeFileSync(summaryPath, JSON.stringify({ ...summary, generatedAt: new Date().toISOString() }, null, 2), 'utf8');
  console.log(`Summary written to ${summaryPath}`);
}


function parseArgs(argv) {
  const result = {
    maxIterations: 20,
    iterationTimeout: 0,
    stallLimit: 2,
    dryRun: false,
    thinking: null,
    model: null,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '--max-iterations':
        result.maxIterations = requirePositiveInt(argv[++i], '--max-iterations');
        break;
      case '--iteration-timeout':
        result.iterationTimeout = requireNonNegativeInt(argv[++i], '--iteration-timeout');
        break;
      case '--stall-limit':
        result.stallLimit = requirePositiveInt(argv[++i], '--stall-limit');
        break;
      case '--thinking':
        result.thinking = argv[++i];
        break;
      case '--model':
        result.model = argv[++i];
        break;
      case '--dry-run':
        result.dryRun = true;
        break;
      case '-h':
      case '--help':
        result.help = true;
        break;
      default:
        fail(`Unknown argument: ${arg}`);
    }
  }
  return result;
}

function requirePositiveInt(value, flag) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed <= 0) fail(`${flag} requires a positive integer, got: ${value}`);
  return parsed;
}

function requireNonNegativeInt(value, flag) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed < 0) fail(`${flag} requires a non-negative integer, got: ${value}`);
  return parsed;
}

function printHelp() {
  console.log(`Usage: node scripts/phase3_iterate.js [options]

Iterates the 'cline' CLI, one bounded session per remaining unchecked P3-* row
in .docs/workflows/sdlc/phases/03/todo.md, until the ledger has no unchecked
rows left (Phase 3 complete) or a bound trips.

Options:
  --max-iterations <n>     Maximum cline sessions to run (default: 20)
  --iteration-timeout <s>  Per-session timeout in seconds, 0 = no timeout (default: 0)
  --stall-limit <n>        Consecutive no-progress iterations before aborting (default: 2)
  --thinking <level>       Forwarded to 'cline --thinking' (none|low|medium|high|xhigh)
  --model <model-id>       Forwarded to 'cline --model'
  --dry-run                Print the next target item and prompt without invoking cline
  -h, --help                Show this help

Exit codes:
  0  Phase 3 complete (no remaining unchecked P3-* rows)
  1  Iteration budget exhausted with items still remaining
  2  Stalled: no checkbox progress for --stall-limit consecutive iterations
  3  Fatal error (e.g. 'cline' not found on PATH)

Session logs and a final summary.json are written to scripts/.phase3-logs/.`);
}

function fail(message, code = 1) {
  console.error(message);
  process.exit(code);
}

main().catch((error) => {
  console.error(`FATAL: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
  process.exit(3);
});
