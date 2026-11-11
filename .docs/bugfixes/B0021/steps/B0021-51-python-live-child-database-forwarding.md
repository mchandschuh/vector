# B0021-51 — Forward explicit database options into the Python live owner child

## Investigation finding

The independent Python live owner received the explicit aggregate `--db-*` options,
but its nested `phase8_real_agent_javascript_test.js` composition did not receive or
forward them. The child therefore failed at `auditDatabaseFromArgv(process.argv)` with
`Specify exactly one of --db-ssl or --no-db-ssl.` before the Python workflow executed.

This is a live-owner database transport defect. It is not a provider refusal, API-key
failure, or model failure.

## Investigation evidence

- Provider-free JavaScript and Python preflight helpers passed.
- Explicit live configuration was present when `.env` was sourced: provider identity
  `openrouter`, API key present; no credential value was logged.
- JavaScript live owner passed independently with a provider-backed receipt and verified
  teardown.
- Python owner passed H1/H2/H3, then failed B1 in its nested child because the child
  lacked the explicit database arguments.
- The Python owner consequently produced no current-run receipt and reported T1 blocked.

## Planned repair

Parse the Python owner's explicit database arguments with the canonical audit parser,
serialize them with the canonical serializer, and append them to the nested JavaScript
composition child. Add a provider-free static regression assertion that the child launch
uses the canonical database argument list.

## Commit sequence

1. Investigation documentation: recorded in `7b95ba0`.
2. Repair and evidence: recorded in `4322987` and the final live aggregate evidence below.

## Repair

`phase8_real_agent_python_test.js` now parses its explicit audit database options and
appends `auditDatabaseArgs(auditDatabase)` to the nested JavaScript composition child.
The Python preflight statically asserts both canonical parser and serializer usage.

## Repair checks

- JavaScript/Python preflight helpers passed.
- Python owner syntax check passed.
- TypeScript no-emit check passed.
- `git diff --check` passed.

Repair commit: `4322987`: `B0021-51 repair Python live child database forwarding`.

## Live validation

- Fresh initialized PostgreSQL fixture with explicit `--db-*` arguments: Python H1/H2/H3,
  B1, E1, and T1 passed; `PYTHON_DURABLE_REAL_AGENT`,
  `PYTHON_SUCCESSOR_EXECUTION_REVIEW`, and `PYTHON_LIVE_TEARDOWN` were proven.
- Current-run receipt: owner `audit.phase8-real-agent-python`, evidence kind
  `p8-python-live`, provider-backed, provider `openrouter`, model
  `openai/gpt-5.6-luna`, event log present, teardown verified.
- The independent JavaScript owner also passed with a provider-backed current-run receipt
  and verified teardown.
- Full live-enabled aggregate: `bash scripts/audit_log_all.sh --allow-live-agents --strict`
  passed 158/158 audits with 0 failures and 0 blocks; both live receipts were current-run
  provider-backed receipts and aggregate teardown/absence passed.