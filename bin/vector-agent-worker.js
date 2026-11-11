#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { loadConfiguredAgentWorkerFactory, assertWorkerBuild } from '../dist/runner/AgentWorkerRuntimeFactory.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const endpoint = process.env.VECTOR_SERVER_ENDPOINT;
if (!endpoint) { console.error(JSON.stringify({ error: 'VECTOR_SERVER_ENDPOINT_MISSING', message: 'VECTOR_SERVER_ENDPOINT is required.' })); process.exitCode = 1; }
else {
  try {
    await assertWorkerBuild(root);
    const factory = await loadConfiguredAgentWorkerFactory();
    const worker = await factory.create();
    const shutdown = () => { void worker.stop(); };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
    await worker.start();
  } catch (error) {
    console.error(JSON.stringify({ error: error instanceof Error ? error.message : 'AGENT_WORKER_START_FAILED' }));
    process.exitCode = 1;
  }
}