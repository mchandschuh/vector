#!/usr/bin/env node
/**
 * Deprecated migration wrapper.
 *
 * Planning, decomposition, and ACT implementation no longer coexist in this
 * entrypoint. Use automation/orchestrator.js with a direct `pipeline` config:
 * planner -> problem_decomposer -> one or more sequential implementors.
 */
const message = `automation/step_iterator.js has been retired.

Use the direct in-process role pipeline instead:
  node automation/orchestrator.js --config <pipeline-config.json>

See automation/README.md and automation/phase5a_orchestrator_config.json for
the planner -> problem_decomposer -> sequential implementor configuration.`;

console.error(message);
process.exit(process.argv.includes('--help') || process.argv.includes('-h') ? 0 : 1);