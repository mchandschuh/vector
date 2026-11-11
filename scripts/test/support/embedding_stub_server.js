#!/usr/bin/env node

/**
 * A local OpenRouter-compatible embeddings endpoint for offline feature audits.
 * The parent audit controls one-shot retry/failure behavior through stateFile.
 */
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';

const [stateFile, apiKey] = process.argv.slice(2);
if (!stateFile || !apiKey) throw new Error('Expected state file and API key arguments');

function readState() {
  return JSON.parse(readFileSync(stateFile, 'utf8'));
}

function writeState(state) {
  writeFileSync(stateFile, JSON.stringify(state));
}

function vectorFor(input) {
  const text = input.toLowerCase();
  const vector = Array(1536).fill(0);
  if (text.includes('message queue') || text.includes('broker')) vector[1] = 1;
  else if (text.includes('lexical ranking')) { vector[0] = 0; vector[1] = 1; }
  else if (text.includes('ranking exact')) { vector[0] = 1; vector[1] = 0; }
  else if (text.includes('ranking close')) { vector[0] = 0.8; vector[1] = 0.6; }
  else if (text.includes('ranking weak')) { vector[0] = 0.2; vector[1] = 0.98; }
  else if (text.includes('ranking query')) { vector[0] = 1; vector[1] = 0; }
  else if (text.includes('postgresql') || text.includes('vector database')) vector[0] = 1;
  else { vector[0] = 0.5; vector[1] = 0.5; }
  return vector;
}

const server = createServer((request, response) => {
  if (request.method !== 'POST' || request.url !== '/embeddings') {
    response.writeHead(404).end();
    return;
  }
  let body = '';
  request.setEncoding('utf8');
  request.on('data', (chunk) => { body += chunk; });
  request.on('end', () => {
    const state = readState();
    state.requestCount = (state.requestCount ?? 0) + 1;
    if ((state.retryNext ?? 0) > 0) {
      state.retryNext -= 1;
      state.retryResponses = (state.retryResponses ?? 0) + 1;
      writeState(state);
      response.writeHead(429, { 'content-type': 'text/plain', 'retry-after': '0' }).end('synthetic rate limit');
      return;
    }
    if ((state.failNext ?? 0) > 0) {
      state.failNext -= 1;
      state.failureResponses = (state.failureResponses ?? 0) + 1;
      writeState(state);
      response.writeHead(500, { 'content-type': 'text/plain' }).end(`synthetic failure leaked-key=${apiKey}`);
      return;
    }

    const payload = JSON.parse(body);
    const input = Array.isArray(payload.input) ? payload.input : [payload.input];
    state.inputs = [...(state.inputs ?? []), ...input.map(String)];
    state.successResponses = (state.successResponses ?? 0) + 1;
    writeState(state);
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
      model: payload.model,
      data: input.map((value, index) => ({ index, embedding: vectorFor(String(value)) })),
    }));
  });
});

server.listen(0, '127.0.0.1', () => {
  const address = server.address();
  const state = readState();
  state.port = typeof address === 'object' && address ? address.port : undefined;
  writeState(state);
});

function shutdown() { server.close(() => process.exit(0)); }
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);