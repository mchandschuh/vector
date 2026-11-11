# Lessons learned building a headless plan -> act loop on `@cline/sdk`

**Date:** 2026-09-10/11
**Context:** Building `scripts/phase4_iterate.js`, a Node.js script that drives
each `.docs/workflows/sdlc/phases/04/steps/P4-*.md` step through a plan phase and
an act phase unattended, closing out `.docs/workflows/sdlc/phases/04/todo.md` rows.
**Predecessor:** [`cline_cli_automation_lessons.md`](./cline_cli_automation_lessons.md)
documents the Phase 03 script (`scripts/phase3_iterate.js`), which spawns the
`cline` CLI binary as a child process. This document is a distinct follow-on: it
covers why Phase 04's script abandoned the CLI-binary approach for the
`@cline/sdk` (`@cline/core`) library directly, and the plan/act mode-switch
mechanics that only became visible once decompiling the library.
**Audience:** Anyone building unattended plan-then-act automation on Cline,
including a future Vector-hosted role runner (see
`.docs/workflows/sdlc/phases/06/README.md`).

---

## Executive summary

There is currently **no supported way to get a single Cline conversation to move
from plan mode to act mode headlessly** — not via the CLI binary, not via the
public SDK. Two independent, real API surfaces that *look* like they should do
this (`cline --json --id <sessionId> "<prompt>"` and
`ClineCore.send({ sessionId, mode: 'act' })`) do not actually work, for two
unrelated reasons documented below. Both were live-tested to failure, not just
read about, before being ruled out. The working alternative — starting a
second, separate session seeded with the first session's full transcript via
`initialMessages` — is a real, documented SDK pattern (the `readLiveMessages`
doc comment says so explicitly) and was live-verified end-to-end against this
repository's actual working tree. It preserves full conversation context for
the model, but is technically two session IDs, not one continuous session.

A second, unrelated finding: the SDK's `subscribe()` event stream is extremely
verbose by default — per-token streaming deltas plus a fully redundant `"chunk"`
duplicate of every `agent_event` — and a naive "log everything" event recorder
produced a **289 MB** transcript for a single two-session step attempt. Filtering
down to `content_end` (the final, complete value) plus lifecycle events cut that
to **438 KB**, a ~660x reduction, with no loss of the actual final messages,
reasoning, tool calls, or tool output.

## 1. Why the CLI binary's `--id` headless resume doesn't work

`cline --json --id <sessionId> "<prompt>"` is documented as the way to resume a
session non-interactively, but as of the installed CLI version (`3.0.61`) it
unconditionally routes into an interactive/TUI code path and rejects the run:

```
{"type":"error","message":"JSON output mode requires a prompt argument or piped stdin (interactive mode is unsupported)"}
```

This is a confirmed, currently-open upstream bug:
[cline/cline#13239](https://github.com/cline/cline/issues/13239) ("Headless
session resume broken: `--id` + prompt is rejected in `--json` mode"), with an
unmerged fix PR ([#13242](https://github.com/cline/cline/pull/13242)) as of this
writing. This was confirmed by both reproducing the exact failure locally and by
finding the root cause in the linked PR's description: `--id` unconditionally set
`startupTarget = "chat"`, which force-sets `args.interactive = true` and clears
`args.prompt`, so JSON-mode validation rejects the run before the agent starts.

**Takeaway:** don't build headless orchestration around `cline --id` resume in
this CLI generation. Use the SDK directly (see below), or wait for the upstream
fix and re-verify before relying on it.

## 2. Why `ClineCore.send({ sessionId, mode: 'act' })` doesn't work either

This is the more subtle and more important finding, because a first, insufficiently
rigorous test appeared to prove it worked, and that false-positive shaped the
script's design for a while before being caught and corrected.

### The false positive

A standalone smoke test started a session with `mode: 'plan'`, then called
`cline.send({ sessionId, mode: 'act', prompt })` on the same session, and the
target file *was* created. This looked like conclusive proof that `send()`'s
`mode` field flips the session's tool permissions.

### The real test that disproved it

Running the actual orchestration script against this repository's real working
tree (not `/tmp`) showed the same `send({ mode: 'act' })` pattern still rejected
a `run_commands` write with:

```
Command not executed: output redirection (`> .docs/current-task/todo.md`) can modify files, and file modifications are blocked in plan mode.
```

The difference: the first test's target file was under `/tmp`, and the plan-mode
command guard has an explicit, intentional carve-out for `/tmp`/`%TEMP%` writes
regardless of mode (it says so in its own rejection message: *"redirecting output
to /tmp... is allowed"*). The first test "worked" for a reason that had nothing to
do with `send({ mode: 'act' })` actually functioning.

### Root cause, found by decompiling `@cline/core`'s bundled `index.js`

- `SendSessionInput.mode` only changes the `<user_input mode="...">` text
  wrapper around the prompt (a signal to the model), via a function
  effectively `F5(prompt, mode)`. It is not consulted anywhere in tool/hook
  permission resolution.
- The real enforcement — which tools are enabled, and the
  `plan-mode-command-guard` hook that blocks `run_commands`/`apply_patch`
  writes — is built **once**, at `startSession()` time, from a mode-keyed
  preset table (`act`/`plan`/`search`/`minimal`/`yolo`, each with its own
  `enableEditor`/`enableApplyPatch`/etc. flags). `plan`'s preset has
  `enableEditor: false`; `act`'s has `enableEditor: true`. This preset
  selection happens once when the agent runtime is constructed and is never
  rebuilt by a later `send()` call, no matter what `mode` that call passes.
- The interactive TUI's own `switch_to_act_mode` tool (the officially
  supported plan->act mechanism) works by calling a private, unexported
  helper that does `config.mode = newMode; config.extraTools = [...]` and
  reconstructs the tool set for the *next* turn. That helper lives in the CLI
  application layer, not in `@cline/core`'s public exports — the SDK has no
  public equivalent.

**Takeaway:** a per-turn `mode` argument on `send()` is not the same thing as a
mode switch. If a test's target path is under `/tmp` (or any other guard
carve-out), a "successful" plan-mode write does not validate anything about
mode-switch mechanics — always test destructive/mutating behavior against the
real target working tree, not a scratch directory, when validating a
permission boundary.

## 3. The mechanism that does work: seed a new session with the old one's transcript

The SDK documents this pattern explicitly. `ClineCore.readLiveMessages()`'s own
doc comment says: *"Use this when the current conversation matters — e.g.
seeding a replacement session during a plan/act mode switch."*
`StartSessionInput.initialMessages` accepts exactly this.

**Working flow (live-verified against the real repo, not `/tmp`):**

1. `cline.start({ config: { mode: 'plan', ... }, interactive: true, prompt })`
   — `interactive: true` is required so the session stays resident afterward
   (a non-interactive session is torn down as soon as its one turn completes,
   which would make a second same-session turn fail with
   `SessionNotFoundError`; confirmed by triggering that exact error while
   exploring this).
2. Optionally, a second `cline.send({ sessionId, mode: 'plan', prompt })` on
   that same session for a follow-up **still in plan mode** — this is fine and
   does not run into the mode-switch problem above, since no mode change is
   being requested. (This repo's script uses this for a self-authored markdown
   "memory dump"/handoff-record turn before execution; see below.)
3. `const planMessages = await cline.readMessages(planSessionId);`
4. `cline.start({ config: { mode: 'act', ... }, initialMessages: planMessages, prompt })`
   — a **new** session, but the model sees the entire prior conversation as
   context, and this session's tool preset is correctly `act` from the start.

This was verified to correctly: (a) refuse to write a file during the plan
session against the real repo cwd, and (b) actually write it in the seeded act
session, with no plan-mode rejection.

**Important nuance for downstream consumers:** this is same-*conversation*,
not same-*session*. `cline history` shows two distinct session IDs. If a
consuming system needs a single durable session identifier across the full
plan->act lifecycle of one unit of work, it needs to track that pairing itself
(the Phase 04 script logs both IDs per step attempt); the SDK does not expose
a single ID that spans both.

## 4. Extra value from a second plan-mode turn: a self-authored memory dump

Beyond the minimum needed for the mode switch, sending a **second** turn on the
plan session (still in plan mode, so no permission concerns) asking the agent to
write a markdown "handoff record" — the full plan, every file/fact it consulted,
its assumptions and open questions, and the exact commands it intends to run —
produces a genuinely useful artifact beyond what raw transcript replay gives you:

- It is a **durable, human-readable log artifact** per attempt, independent of
  the raw JSON event stream, useful for later debugging/audit without replaying
  the conversation.
- It is a **natural consolidation checkpoint**: the model is asked to
  self-summarize its own reasoning into one coherent document rather than
  relying on an external reader to reconstruct intent from a multi-turn raw
  transcript.
- In practice, act sessions seeded with a richer handoff record did more
  thorough, more accurate work in testing (e.g., running the actual closing
  audit/lint/typecheck commands the step required) than early runs without it.

This is optional (skippable) since it costs one extra LLM call per attempt.

## 5. The SDK's event stream is extremely verbose by default — filter before logging

`cline.subscribe(listener)` emits, for every turn:

- A `type: "chunk"` event that is a **fully redundant** raw-wire-format
  duplicate of the corresponding `agent_event` — used for hub/remote
  transport, not needed for a local logger.
- One `content_start`/`content_update` event **per streaming token/delta**,
  for every text block, reasoning block, and tool call/output — because the
  underlying model call always streams.
- Exactly one `content_end` event per content block carrying the **complete,
  final accumulated value** — this is the only per-content-block event a
  headless logger actually needs.

Measured on one real run: a single two-session step attempt produced a
**289 MB**, 20,149-line `events.jsonl` when every event was logged unfiltered.
Filtering out `chunk` events and `content_start`/`content_update` (keeping
`content_end` plus `iteration_start/end`, `usage`, `done`, `status`,
`session_snapshot`, `error`) cut the same run's log to **438 KB**, 80 lines — a
~660x reduction — with zero loss of the actual final messages, reasoning, tool
calls, or tool outputs (verified by diffing the plan/act text artifacts, which
are captured independently of the event log, against what the filtered log
still contained).

There is no session-config flag to disable streaming at the source (checked
`CoreSessionConfig`/`CoreModelConfig` — no such option exists); the filtering
has to happen in the consumer's own event handler.

**A separate, easy-to-miss timing bug found while implementing this:** for a
**non-interactive** `start()` call, the promise does not resolve until the
entire turn (including every streamed event) has already fired. A
`subscribe(listener, { sessionId })` call made *after* `start()` resolves — even
one that reads the just-assigned `sessionId` — will filter against a value that
was set too late to have caught any of that turn's events, silently producing an
empty/near-empty log with no error. The fix: subscribe *before* calling
`start()`, and if only one session runs at a time (no concurrent sessions in
flight), it's safe to subscribe unconditionally rather than filtering by
`sessionId` at all.

## 6. Practical checklist for anyone building on this pattern

1. Do not assume a `mode` parameter on any per-turn API call changes tool
   permissions. Only the `mode` present at `start()` time is load-bearing for
   permissions; a later `mode` argument (`send()`) only affects prompt framing.
2. Always validate a mode/permission boundary against the real target working
   tree the automation will actually run against — never against `/tmp` or
   another exempted scratch path, which can produce a false pass.
3. Use `interactive: true` for any session that needs more than one turn
   (including "one plan turn + one memory-dump turn" before being replaced);
   non-interactive sessions are torn down after their single turn.
4. To hand off from a plan session to an act session, read the plan session's
   messages with `readMessages()`/`readLiveMessages()` and pass them as
   `initialMessages` to a new session started with the target mode. Track both
   session IDs if the caller needs to correlate them later.
5. Subscribe to `cline.subscribe()` before calling `start()`, not after —
   otherwise a non-interactive turn's entire event stream can be missed
   silently.
6. Filter the event stream before persisting it: drop `type: "chunk"` and
   `content_start`/`content_update`; keep `content_end` and the lifecycle
   events. Offer an escape hatch (e.g. a `--verbose-events` flag) for anyone
   who genuinely needs the raw stream.
7. Decompiling the installed `@cline/core`/CLI bundle (`npm pack`, extract,
   `node --check`/grep the minified `index.js`) was a reliable, repeatable way
   to get ground truth when the public docs and type declarations were silent
   or ambiguous about internal behavior (mode-preset tables, the plan-mode
   guard's exact exemptions, the TUI's private mode-switch helper). This is a
   viable technique to reach for again when a similar "should work per the
   docs but doesn't" situation comes up.

## 7. Tag every commit message with the step/artifact ID that defines it

## 8. Profile-owned runtime settings are a separate configuration boundary

The B0001 correction established an important boundary for unattended Cline execution:
the durable Workflow profile owns immutable role policy and an extensible `agentSettings`
object, while the application owns secret injection. `systemPrompt` is literal bounded
profile data; `modelChain` is an ordered role-owned list of opaque provider/model entries.
The runtime resolves the exact enabled profile/version, carries the complete settings
object, and selects only the first entry until fallback/escalation is explicitly designed.

The adapter, not the global Cline profile or `~/.cline` settings, derives the SDK's
`providerId`, `modelId`, `systemPrompt`, and API-key input. Stable profile policy is
composed with transient bounded Workflow context immediately before startup. Raw prompts,
credentials, transcripts, and sensitive context do not belong in descriptors, manifests,
durable context receipts, traces, or failure receipts. A fake-SDK audit can prove this
mapping and restricted tool policy, but it cannot prove provider availability or real
workflow completion.

The fresh B0001/P8-18 validation demonstrated the distinction: the corrected path reached
SDK session start without reproducing the earlier `undefined.trim` symptom, but the SDK
returned `finishReason=error` before any tool call. The run therefore remains blocked rather
than being treated as successful from a finish reason or fake-SDK result. Operators must
retain the exact fresh-process log, provider/model/credential prerequisites, and teardown
absence evidence when diagnosing the next live attempt. The direct interactive prototype
is not evidence for the durable Workflow path, and the separate Python audit remains a
future owner rather than an implicit B0001 migration target.

While this document was being written, the Phase 04 step files
(`P4-08`...`P4-13`) were independently updated to prefix each step's mandated
commit message with that step's own ID, e.g. `Add shared-library impact
query` became `P4-08-shared-library-impact-query: Add shared-library impact
query`. The same convention should be applied going forward, including by any
plan->act automation like `scripts/phase4_iterate.js`: every commit a script
or agent makes on behalf of a specific ledger row, step file, or other named
planning artifact should have its subject line prefixed with that artifact's
identifier (its step ID, ADR number, ticket ID, etc.), not just a bare
human-readable summary.

This matters specifically for unattended automation: a plan->act script may
run many step attempts across a long session, and some attempts fail/retry
before succeeding. A `git log` that only shows bare summaries like "Add
shared-library impact query" gives no fast way to tell, from history alone,
which ledger row a given commit closes out, whether an attempt was a retry of
a previous one, or which step's automation prompt produced it. A consistent
`<artifact-id>: <summary>` prefix makes that traceable directly from `git log
--oneline` without cross-referencing the ledger or the run's log files.

## References

- `scripts/phase4_iterate.js` — the orchestration script this document
  documents lessons from, including `buildMemoryDumpPrompt()`,
  `shouldLogEvent()`, and the two-session plan->act handoff in
  `runStepSession()`.
- `scripts/.phase4-logs/` — per-attempt plan/memory-dump/act text artifacts and
  filtered event transcripts (gitignored; regenerated per run).
- [`cline_cli_automation_lessons.md`](./cline_cli_automation_lessons.md) — the
  Phase 03 predecessor document, covering the CLI binary's shared mutable
  `~/.cline/data/globalState.json` "current mode" hazard. That hazard does not
  apply to the SDK-based approach in this document: mode is passed explicitly
  per `start()`/`send()` call, not read from shared global state.
- [cline/cline#13239](https://github.com/cline/cline/issues/13239) /
  [PR #13242](https://github.com/cline/cline/pull/13242) — the open upstream
  `--id` headless-resume bug.
- [`phase5_iterate_supervised_run_2026-09-11.md`](./phase5_iterate_supervised_run_2026-09-11.md)
  — a real supervised run of `automation/step_iterator.js` (the generalized
  successor to `scripts/phase4_iterate.js` this document describes) against Phase
  05's Phase 5A checkpoint. Found a live bug in `classifyFailure()`/`main()`'s
  `closed` check: once an earlier attempt within a step's own retry budget commits
  real work but then fails technically, `before` (the pre-attempt checkbox state)
  reads `true` on every subsequent attempt for that step, permanently preventing
  `closed` from ever being true again even when a later attempt is fully clean --
  a concrete, live instance of the retry-state-tracking hazard this document's
  § on the two-session plan/act handoff is adjacent to.
- `.docs/workflows/sdlc/phases/06/README.md` — the longer-term planned role
  runner / agent orchestration concept this experience is most directly
  relevant to.
- `.docs/workflows/sdlc/phases/04/autorun_script_prompt.md` — the seed prompt
  for a supervised, hardened run of `scripts/phase4_iterate.js` (technical vs.
  semantic failure classification, a status.json heartbeat, run.log line
  numbers for citation, and graceful SIGINT/SIGTERM cancellation via
  `cline.abort()`), prepared after this document was written. Any lessons
  doc written by that supervised run should link back here.
- [`phase4_iterate_supervised_run_2026-09-11.md`](./phase4_iterate_supervised_run_2026-09-11.md)
  — the lessons doc written by that supervised run, which **ran the
  Phase 04 ledger to completion**: every row P4-01 through P4-13 ended
  up `[x]`, with P4-08 through P4-13 (6 steps, ~7,200 insertions across
  68 files) closed autonomously by `minimax/minimax-m3` during this
  session, across 9 attempts (1 real semantic failure correctly
  classified, 1 external SIGTERM correctly handled by the script's own
  graceful-cancellation path, 7 clean first-try closes). Covers: live
  observability enhancements (live-events JSONL with per-line
  `agentRole`/`subPhase` discriminators, throttled status.json
  activity block, filesTouched per-operation history, bounded run.log
  iteration lines, hook-event handling); the `--dry-run`-truncates-
  run.log drive-by bugfix; the `max_iterations` / `aborted` /
  `mistake_limit` distinction in `classifyFailure()`; a §12 fidelity
  check (technical retry ↔ semantic revision mapping observed to be
  faithful across every attempt); concrete gaps to
  `workflow_module_detailed_design.md` §23/§24/§37 (no claim_token, no
  expires_at, no worker_instance, no central queue, no separate
  heartbeat reaper); a ground-truth plan-vs-implementor tool-mix and
  cost characterization from `subPhase` tagging (planner never edits;
  memory-dump is always exactly 1 iteration; implementor costs ~5-6x
  more in tokens/dollars); evidence for/against `minimax/minimax-m3`
  as the default act-mode model (one real semantic failure that did
  NOT recur on retry, suggesting a fluke/context-budget edge case
  rather than a structural inability); and a real script bug (the
  `agentRole` field was computed but never actually reached
  `status.json`, root-caused and fixed) caught live during the run.
  The `agentRole` naming follows the user's framing of forward-
  compatibility with multi-agent iteration cycles (implementor /
  tester / reviewer alternating within an attempt, with a future
  monitoring agent reading their combined event logs) — both tabled
  for this run, but the naming and plumbing are designed to support
  them.

## Addendum: superseded by `automation/step_iterator.js`

`scripts/phase4_iterate.js` (the script this document and the supervised-run
document above are about) has been generalized into
[`automation/step_iterator.js`](../../automation/step_iterator.js), which
carries forward every mechanism this document describes — the two-session
plan/act handoff, the filtered event stream, `classifyFailure()`, the
`status.json` heartbeat, and graceful cancellation — unchanged. Only step
discovery, ID parsing, checkbox detection, and prompt-text specifics became
configurable so any future phase/module step package can reuse the same
automation. See [`automation/README.md`](../../automation/README.md) for
current usage documentation and a full flag-by-flag migration table from
`phase4_iterate.js`. This document and its predecessor/successor
(`cline_cli_automation_lessons.md`,
`phase4_iterate_supervised_run_2026-09-11.md`) remain the authoritative
record of *why* the script works the way it does; they are not rewritten
here.

`step_iterator.js` was later refactored into a thin CLI entrypoint over
independently constructed classes under `automation/lib/`, and paired with
a new `automation/orchestrator.js` (a scheduled-monitoring replacement for
continuous human/agent polling). See
[`automation_orchestrator_design_notes.md`](./automation_orchestrator_design_notes.md)
for the rationale, OOP design, and cheap-reviewer-model evidence.
