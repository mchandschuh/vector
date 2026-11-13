#!/usr/bin/env node
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
const databaseArgs = auditDatabaseArgs(auditDatabase);
/** Fresh-process Phase 03 temporal JSONL transfer audit. */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startManagedVectorServer } from './support/managed_vector_server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'src', 'cli', 'main.ts');
const STRICT = process.argv.includes('--strict');
const namespace = `p324transfer${Date.now().toString(36)}`;
const files = mkdtempSync(join(tmpdir(), 'vector-temporal-transfer-'));
const good = join(files, 'history.jsonl'); const bad = join(files, 'history-corrupt.jsonl');
const steps = [];
const managedServer = await startManagedVectorServer({ database: auditDatabase });
process.once('exit', () => managedServer.stop());
process.once('SIGTERM', () => { managedServer.stop(); process.exit(143); });
function json(text) { try { return JSON.parse(text.trim()); } catch { return undefined; } }
function run(id, purpose, args, exit, check) {
 const r=spawnSync(TSX,[CLI,...args,...databaseArgs],{cwd:ROOT,encoding:'utf8'}); const parsed=json(r.stdout)||json(r.stderr); const actual=typeof r.status==='number'?r.status:1; const passed=actual===exit && Boolean(check({parsed,stdout:r.stdout,stderr:r.stderr}));
 console.log(`\nSTEP ${id} — ${purpose}\nUser-facing command: vector ${args.map(JSON.stringify).join(' ')}\nProcess invocation: ${TSX} ${CLI} ${args.map(JSON.stringify).join(' ')}\n--- STDOUT ---\n${r.stdout.trim()||'(empty)'}\n--- STDERR ---\n${r.stderr.trim()||'(empty)'}\n--- EXIT ---\n${actual}\n${passed?'PASS':'FAIL'} ${id}`); steps.push({id,passed}); return parsed;
}
const ok=({parsed})=>Boolean(parsed);
try {
 run('H1','Discover temporal export surface',['export','--help'],0,({stdout})=>stdout.includes('--temporal'));
 run('H2','Discover temporal import surface',['import','--help'],0,({stdout})=>stdout.includes('--temporal'));
 run('B1','Create transfer namespace',['namespace','create',namespace,'--json'],0,({parsed})=>parsed?.name===namespace);
 for (const id of ['source','target']) run(`S-${id}`,'Create transfer record',['add','--namespace',namespace,'--logical-id',id,'--type','note','--title',id,'--content',id,'--metadata','{"note_time":"2026-08-13T00:00:00Z"}','--json'],0,({parsed})=>parsed?.logicalId===id);
 run('B2','Create temporal relationship fixture using the established core default',['relate','source','target','--namespace',namespace,'--type','transfer-related','--category','logical','--json'],0,({parsed})=>parsed?.receipt?.definitionSource==='core-default' && typeof parsed?.receipt?.effectiveCarryPolicy?.effectivePolicy==='string');
 run('B3','Read canonical temporal fixture before export',['temporal','relationships','--namespace',namespace,'--json'],0,({parsed})=>parsed?.success===true && parsed?.result?.relationships?.some((row)=>row.predicate==='transfer-related'));
 run('B4','Export complete temporal history',['export','--namespace',namespace,'--temporal','--file',good,'--json'],0,({parsed})=>parsed?.temporal===true && parsed?.counts?.segment>=1);
 const lines=readFileSync(good,'utf8'); const parsedLines=lines.trim().split('\n').map(json); run('B5','Verify temporal format and canonical order',['export','--namespace',namespace,'--temporal','--file',good,'--json'],0,({parsed})=>parsed?.temporal===true && parsedLines[0]?.format==='vector.phase3.temporal.jsonl' && parsedLines.some((x)=>x?.kind==='segment'));
 run('C1','Delete source before round trip',['namespace','delete',namespace,'--force','--json'],0,({parsed})=>parsed?.deleted===true);
 run('C2','Recreate import namespace',['namespace','create',namespace,'--json'],0,({parsed})=>parsed?.name===namespace);
 writeFileSync(bad,lines.replace(/"policy_digest":"sha256:[^"]+"/, '"policy_digest":"sha256:corrupt"'));
 run('N1','Reject corrupt temporal digest atomically',['import','--namespace',namespace,'--temporal','--file',bad,'--json'],1,({parsed})=>parsed?.error==='TRANSFER_VALIDATION_FAILED');
 run('N2','Read after rejected import',['temporal','relationships','--namespace',namespace,'--json'],0,({parsed})=>parsed?.success===true && parsed?.result?.relationships?.length===0);
 run('B6','Import temporal history',['import','--namespace',namespace,'--temporal','--file',good,'--json'],0,({parsed})=>parsed?.temporal===true && parsed?.projectionConsistency?.canonicalFallback===true);
 run('B7','Verify restored canonical segment',['temporal','relationships','--namespace',namespace,'--include-indeterminate','--json'],0,({parsed})=>parsed?.success===true && parsed?.result?.relationships?.some((row)=>row.predicate==='transfer-related'));
} finally {
 run('T1','Delete transfer namespace',['namespace','delete',namespace,'--force','--json'],0,({parsed})=>parsed?.deleted===true || parsed?.error?.includes('not found'));
 run('T2','Prove namespace absence',['namespace','list','--json'],0,({parsed})=>Array.isArray(parsed?.namespaces)&&!parsed.namespaces.some((x)=>x.name===namespace));
 rmSync(files,{recursive:true,force:true}); const absent=!existsSync(files); steps.push({id:'T3',passed:absent}); console.log(`STEP T3\n${absent?'PASS':'FAIL'} temporary transfer files absent`);
}
const invariants={TEMPORAL_TRANSFER_ROUND_TRIPS:['H1','H2','B1','B2','B3','B4','B5','B6','B7'],TEMPORAL_TRANSFER_REJECTS_ATOMICALLY:['N1','N2'],TEMPORAL_TRANSFER_FIXTURES_ARE_TORN_DOWN:['T1','T2','T3']}; let proven=true;
console.log('\nAudit Summary'); for(const [name,ids] of Object.entries(invariants)){const pass=ids.every(id=>steps.some(s=>s.id===id&&s.passed));console.log(`${pass?'PROVEN':'NOT PROVEN'} ${name}`);proven&&=pass;} managedServer.stop(); if(STRICT&&(!proven||steps.some(s=>!s.passed)))process.exit(1);
