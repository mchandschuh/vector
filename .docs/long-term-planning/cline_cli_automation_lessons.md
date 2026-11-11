# Lessons learned automating `cline` CLI iteration loops

**Date:** 2026-09-10
**Context:** Building `scripts/phase3_iterate.js`, a Node.js script that spawns the
`cline` CLI (local binary at `/usr/bin/cline`) repeatedly to close out
`.docs/workflows/sdlc/phases/03/todo.md` items unattended.
**Audience:** Anyone building unattended/scheduled/cloud automation on top of the
`cline` CLI, including a future Vector-hosted role runner (see
`.docs/workflows/sdlc/phases/06/README.md`).

---

## Executive summary

The `cline` CLI is scriptable and produces a structured `--json` event stream
suitable for programmatic orchestration, but its **default local state directory
is shared, mutable, and read live by every process at startup** — including
concurrent interactive sessions. An orchestration script that spawns `cline`
without isolating that state is silently exposed to whatever plan/act mode (and
other global settings) some *other* `cline` process last left behind. This
produced a real, reproducible failure during development: two full scripted
iterations "completed" successfully (exit code 0, no error) while making zero
actual progress, because the CLI silently ran in plan mode and therefore refused
every file edit and commit.

The general lesson: **treat `cline`'s on-disk state as an external dependency
that must be pinned/isolated per orchestrated run, the same way you would pin a
database connection string or a temp directory** — never assume a CLI flag alone
determines runtime behavior when a persistent, shared, mutable state file also
exists.

---

## 1. The `cline` CLI is well-suited to scripted iteration

- `cline --json -p "<prompt>" --auto-approve true` streams newline-delimited JSON
  events (`hook_event`, `agent_event` with nested `iteration_start`,
  `content_start`/`content_end`, `tool_call`, `usage`, `done`, and a final
  top-level `run_result` line) suitable for machine parsing without scraping
  human-formatted terminal output.
- Useful per-session controls exist and work as documented: `--thinking
  <level>`, `--model <id>`, `--timeout <seconds>`, `-c/--cwd <path>`,
  `--retries <n>`.
- The CLI exits with a real process exit code and the `run_result` JSON line's
  `finishReason` field (`completed`, `aborted`, `error`) is a reliable machine
  signal — but **`finishReason: "completed"` only means the model ended its
  turn cleanly, not that it made the requested change.** Our orchestration
  script had to independently verify progress (re-scanning the target
  checklist file's checkbox state before/after each session) rather than
  trusting `finishReason` or exit code alone as a completion signal.
- Bounding each spawned session (`--max-iterations`, `--iteration-timeout`,
  `--stall-limit` in our script) is necessary discipline for any unattended
  loop: an agent that makes no progress for N consecutive iterations should
  halt and surface a diagnostic rather than silently loop and burn tokens.

## 2. `cline`'s default local state is shared, mutable, and read live — this caused a real failure

### What we observed

While iterating on the Phase 03 automation script, two consecutive spawned
`cline` sessions targeting the same ledger item (`P3-24`) each reported
`finishReason: "completed"`, exit code `0`, and *zero* checkbox progress. Both
session transcripts contained the identical, self-explanatory text:

> "I'm in Plan mode, so I have not edited files, run mutating commands, or
> committed. Please approve this plan and switch to Act mode for execution."

The orchestration script's stall detector correctly caught this and aborted
after 2 unproductive iterations — but the *underlying cause* was not a script
bug or a bad prompt. It was a hidden dependency on shared, mutable global state.

### Root cause

`cline`'s default data directory (`~/.cline/data/`) stores `globalState.json`,
which includes a `mode` key (`"plan"` or `"act"`) plus a
`strictPlanModeEnabled` flag. **Every spawned `cline` process — including
scripted, non-interactive, `-p`-driven ones — reads this key at startup and
governs its own tool-use behavior by it.** This file is not copied,
snapshotted, or given per-process defaults; it is the *same file* read/written
by:

- Every interactive `cline` session (CLI TUI, VS Code extension, etc.) on the
  host, and
- Every scripted/background `cline -p ...` invocation that does not pass
  `--data-dir`.

We proved this experimentally:

1. With the shared `globalState.json`'s `mode` forced to `"plan"`, a fresh
   `cline --json -p "create a file..." --auto-approve true` run refused to
   create the file and asked to switch to act mode — reproducibly, every time.
2. With `mode` forced back to `"act"`, the identical command created the file
   successfully every time.
3. Passing `--auto-approve true` had **no effect** on this behavior in either
   direction — it only governs whether individual tool-call approval prompts
   are auto-accepted, not which mode governs what the agent is willing to
   attempt in the first place.

In our case, the shared state landed on `"plan"` because the *interactive*
Cline session driving the human-in-the-loop conversation that was iterating on
the script was itself being switched between plan and act mode at the time —
an entirely ordinary, expected user action for that session, but one that
silently reached into and altered the behavior of unrelated background
processes because they shared the same state file.

### Why this is a general risk, not a one-off

Any of the following common automation patterns share this exposure:

- A scheduled/cron job spawning `cline -p ...` on a workstation where a human
  also uses `cline` interactively.
- Multiple concurrent scripted loops (e.g., one per SDLC phase) spawning
  `cline` from the same host/user without isolation — they would silently
  fight over the same `mode` key.
- A future Vector-hosted "role runner" (per `.docs/workflows/sdlc/phases/06/`
  planning) that might spawn many `cline` sessions per host/container; without
  per-run isolation, one session's state changes (mode, model selection,
  reasoning effort, etc. — `globalState.json` holds dozens of such keys) could
  leak into another's.

## 3. The fix: give every orchestrated session an isolated, pinned data directory

`cline --help` exposes `--data-dir <path>` ("Use isolated local state at this
directory path (default: `~/.cline/data`)"). Our script now uses it correctly:

1. Before starting any iteration loop, build a private directory (e.g.
   `scripts/.phase3-logs/cline-data/`).
2. Copy over `secrets.json` and `settings/` from the real `~/.cline/data/` so
   API keys/provider configuration still resolve — these are safe to share
   read-only since they're not runtime-mode state.
3. Write a **fresh** `globalState.json` into the isolated directory, seeded
   from the real one but with `mode` explicitly forced to `"act"` and
   `strictPlanModeEnabled` forced to `false`. This makes the effective mode a
   property of the *orchestration run*, not of whatever any other `cline`
   process last left behind.
4. Pass `--data-dir <that isolated directory>` on every spawned `cline`
   invocation for the life of the script.

This was verified to work: with the *real*, shared `~/.cline/data` deliberately
left in `"plan"` mode, a spawned session using the isolated `--data-dir`
correctly ran in act mode (confirmed via its own `globalState.json` contents
and its transcript, which referenced "Act mode" and issued real tool calls)
— completely decoupled from the shared state's mode at the time.

### Generalized recommendation

For **any** automation that spawns `cline` non-interactively:

- **Always pass `--data-dir`** pointing at a directory owned by that
  automation run (or that class of automation, e.g. one per CI job or per
  scheduled task), never rely on the default `~/.cline/data`.
- **Seed the isolated directory's `globalState.json` explicitly** rather than
  assuming any default — pin `mode`, and any other behaviorally significant
  key the automation depends on (model IDs, reasoning effort, thinking
  budgets), rather than inheriting whatever an interactive session last set.
- **Do not trust `--auto-approve` or CLI flags alone** to fully determine
  agent behavior — persisted state can override or interact with flags in
  ways that are not visible from the invoking command line.
- **Treat `finishReason`/exit code as necessary but not sufficient** evidence
  of task completion. Verify the actual expected side effect (file diff,
  checklist state, test pass/fail, commit presence) independently after each
  session, exactly as the repository's own `process` skill already requires
  for any completion claim.
- **Log the raw `--json` event stream per session** (as our script does to
  `scripts/.phase3-logs/iteration-NNN.jsonl`) — the plan/act refusal text is
  only visible by inspecting the transcript; it does not surface as a
  distinguishable exit code or `finishReason` value (`"completed"`, not
  `"blocked"` or similar), so silent failures are only diagnosable from logs.

## 4. Secondary observations relevant to future automation

- **Stall detection is necessary, not optional.** Even with correct mode
  isolation, a scripted `cline` session can legitimately choose to produce
  only a plan/investigation and explicitly ask for approval to act (a
  reasonable model behavior when it judges a ledger item ambiguous or
  under-specified) — model caution and mode-forced refusal look similar in
  transcript prose but have different remediations (better prompting vs.
  infrastructure fix). Bounding consecutive no-progress iterations
  (`--stall-limit`) prevents burning budget on either failure mode
  indefinitely, but a human should periodically read the transcripts to tell
  the two apart.
- **Prompt scope discipline matters.** Directing each spawned session at
  exactly one ledger item by ID, explicitly listing the other remaining items
  as out-of-scope, and requiring it to follow the repository's own `process`
  skill (dossier discipline, evidence tiers, honest status) kept sessions from
  wandering into unrelated ledger rows even before the mode-isolation fix was
  in place.
- **`cline history`** (interactive terminal command, not scriptable via
  `--json` in the same way) is a useful manual cross-check during development
  to see cost/status/model per session across both interactive and scripted
  invocations, since they share the same history store.
- **Session logs are large.** A handful of iterations produced multi-hundred-KB
  `.jsonl` files (dominated by per-token `content_start` streaming events).
  Any long-running automation should rotate/prune `scripts/.phase3-logs/`
  (already `.gitignore`d) rather than accumulate it indefinitely, and should
  prefer summarizing (as our `summarizeLine()` helper does for console output)
  over printing raw JSON when a human is watching live.

## 5. Open questions for future cloud/hosted automation

These are not yet answered and matter if Vector or a related system moves
toward the Phase 06 "role runner" concept of many concurrent, possibly
containerized `cline` invocations:

1. Does `--data-dir` fully isolate *all* behaviorally significant state (model
   selection, MCP server registration, hook configuration, skills), or only
   some of it? We only verified `mode`/`strictPlanModeEnabled` and
   auth/settings copy-through; a full inventory of `globalState.json` keys
   that affect runtime behavior versus purely cosmetic/UI keys has not been
   done.
2. Is there a supported non-interactive way to query the *effective* mode a
   given `--data-dir` will produce before spawning a real session (to fail
   fast with a clear diagnostic instead of discovering a mode mismatch only
   after burning a full session's tokens)?
3. For true concurrent/parallel orchestration (multiple ledger items in
   flight at once), does each session need its own `--data-dir`, or can
   isolated-but-shared state be reused safely across concurrent spawns from
   the same script? (Our script runs iterations sequentially, one at a time,
   so this was not tested.)
4. What is the CLI's behavior/contract around `--worktree` (auto-created git
   worktrees) versus the plain `-c/--cwd` approach we used — for a hosted
   multi-agent runner, worktree isolation may be preferable to reduce the risk
   of concurrent sessions colliding on the same working tree, and interacts
   with the state-isolation lessons above in ways not yet explored.

## References

- `scripts/phase3_iterate.js` — the orchestration script this document
  documents lessons from, including `prepareIsolatedClineDataDir()`.
- `scripts/.phase3-logs/` — per-session raw `--json` transcripts and
  `summary.json` (gitignored; regenerated per run).
- `.docs/workflows/sdlc/phases/06/README.md` — the longer-term planned role
  runner / agent orchestration concept this experience is most directly
  relevant to.
- `.cline/skills/process/SKILL.md` (repository `process` skill) — the
  dossier/evidence discipline every spawned session's prompt was instructed to
  follow, independent of the mode-isolation issue.
