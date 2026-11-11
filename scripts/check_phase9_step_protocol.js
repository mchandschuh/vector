#!/usr/bin/env node

/** Check that every Phase 09 step carries the shared testing/recovery/transition protocol. */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = join(process.cwd(), '.docs', 'workflows', 'sdlc', 'phases', '09', 'steps');
const reviewPath = join(process.cwd(), '.docs', 'current-task', 'review.md');
const files = readdirSync(root).filter((name) => /^P9-.*\.md$/u.test(name)).sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));
const required = [
  '<!-- PHASE09_POSTGRES_TESTING_PROTOCOL_START -->',
  'vector-postgres:pg17-age-1.6.0-pgvector-0.8.2',
  'set -a; . ./.env; set +a',
  'npm run prepare:test-db',
  'STOP_BLOCKED',
  'CONTINUE',
  '<!-- PHASE09_POSTGRES_TESTING_PROTOCOL_END -->',
];
const finalReviewRequired = [
  '<!-- PHASE09_FINAL_TRANSITION_REVIEW_START -->',
  '### Mandatory final transition review',
  'During the initial refresh',
  'Final disposition:',
  '`STOP_DEFERRED`',
  'Actual implementation commit hash:',
  'replace `Actual implementation commit hash: PENDING`',
  'copy\nthis complete block',
  'update\nit in place',
  'open the exact successor',
  'A completed commit is not a',
  'actual implementation commit hash before executing',
  'After committing, execute the selected disposition',
  '<!-- PHASE09_FINAL_TRANSITION_REVIEW_END -->',
];
const forbidden = [/VDB_DB_PASSWORD\s*=/u, /VDB_POSTGRES_PASSWORD\s*=/u, /POSTGRES_PASSWORD\s*=/u];
const failures = [];

if (files.length !== 80) failures.push(`expected 80 Phase 09 step files, found ${files.length}`);
for (let id = 1; id <= 80; id += 1) {
  const prefix = `P9-${String(id).padStart(2, '0')}-`;
  if (!files.some((file) => file.startsWith(prefix))) failures.push(`missing contiguous Phase 09 step '${prefix}'`);
}
for (const file of files) {
  const content = readFileSync(join(root, file), 'utf8');
  const successor = content.match(/^- \*\*Successor:\*\* P9-(\d+) — `([^`]+)`/mu);
  if (successor && !files.includes(successor[2])) {
    const historicalP943 = file === 'P9-43-repository-bound-progressive-requirement-discovery-loop.md'
      && successor[2] === 'P9-44-milestone-d-promotion-gate-trusted-requirement-agent-entry.md';
    if (!historicalP943) failures.push(`${file}: successor path '${successor[2]}' does not resolve`);
  }
}

let reviewContent;
try {
  reviewContent = readFileSync(reviewPath, 'utf8');
  if (!reviewContent.includes('Final disposition:')) failures.push(`${reviewPath}: missing 'Final disposition:'`);
} catch (error) {
  failures.push(`${reviewPath}: cannot read current-task review (${error.message})`);
}
for (const file of files) {
  const content = readFileSync(join(root, file), 'utf8');
  for (const marker of required) if (!content.includes(marker)) failures.push(`${file}: missing '${marker}'`);
  for (const marker of finalReviewRequired) if (!content.includes(marker)) failures.push(`${file}: missing final-review text '${marker}'`);
  for (const pattern of forbidden) if (pattern.test(content)) failures.push(`${file}: secret-bearing assignment matches ${pattern}`);
  if ((content.match(/PHASE09_POSTGRES_TESTING_PROTOCOL_START/gu) ?? []).length !== 1) failures.push(`${file}: protocol start marker must occur exactly once`);
  if ((content.match(/PHASE09_POSTGRES_TESTING_PROTOCOL_END/gu) ?? []).length !== 1) failures.push(`${file}: protocol end marker must occur exactly once`);
  if ((content.match(/PHASE09_FINAL_TRANSITION_REVIEW_START/gu) ?? []).length !== 1) failures.push(`${file}: final-review start marker must occur exactly once`);
  if ((content.match(/PHASE09_FINAL_TRANSITION_REVIEW_END/gu) ?? []).length !== 1) failures.push(`${file}: final-review end marker must occur exactly once`);
}

const p943 = 'P9-43-repository-bound-progressive-requirement-discovery-loop.md';
const p943Content = readFileSync(join(root, p943), 'utf8');
for (const marker of ['### P9-43 transition gate', 'open P9-44 immediately', 'If P9-43 is not proven']) {
  if (!p943Content.includes(marker)) failures.push(`${p943}: missing '${marker}'`);
}

if (failures.length) {
  console.error(`Phase 09 step protocol check failed (${failures.length} issue(s)):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(`Phase 09 step protocol check passed: ${files.length} step files contain the shared testing/recovery/continuation contract.`);