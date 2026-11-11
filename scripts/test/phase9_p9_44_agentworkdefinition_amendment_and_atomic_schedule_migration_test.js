#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from 'node:fs';
const root = process.cwd(); const steps = `${root}/.docs/workflows/sdlc/phases/09/steps`;
const files = readdirSync(steps).filter((file) => /^P9-\d+-.*\.md$/u.test(file)); const strict = process.argv.includes('--strict');
const failures=[]; const requireText=(path,text)=>{ if (!readFileSync(path,'utf8').includes(text)) failures.push(`${path}: missing ${text}`); };
if(files.length!==80) failures.push(`expected 80 steps, found ${files.length}`);
for(let n=1;n<=80;n++){ const prefix=`P9-${String(n).padStart(2,'0')}-`; if(!files.some((file)=>file.startsWith(prefix))) failures.push(`missing ${prefix}`); }
for(const path of ['.docs/workflows/workflow/agent_work_definition_detailed_design.md','.docs/workflows/workflow/design_v7.md']){ if(!existsSync(`${root}/${path}`)) failures.push(`missing ${path}`); }
const stable=`${root}/.docs/workflows/workflow/agent_work_definition_detailed_design.md`; requireText(stable,'**Status:** Adopted stable normative'); requireText(stable,'not a JavaScript sandbox');
for (const path of [stable, `${root}/.docs/workflows/workflow/design_v7.md`]) { const markdown=readFileSync(path,'utf8'); if ((markdown.match(/^# /gmu) ?? []).length !== 1) failures.push(`${path}: requires exactly one H1`); if (!/^## 1\. /mu.test(markdown)) failures.push(`${path}: top-level section 1 must be H2`); if ((markdown.match(/^```/gmu) ?? []).length % 2 !== 0) failures.push(`${path}: fences are unbalanced`); }
const checker=`${root}/scripts/check_phase9_step_protocol.js`; requireText(checker,'files.length !== 80'); requireText(checker,'open P9-44 immediately');
const adoption=`${root}/.docs/workflows/sdlc/phases/09/decision-adoption.json`; requireText(adoption,'old P9-44 -> new P9-54'); requireText(adoption,'"oldP944Executed": false');
console.log(failures.length ? `NOT PROVEN P9-44: ${failures.join('; ')}` : 'PROVEN P9_44_ADOPTION P9_44_SCHEDULE_80 P9_44_NO_RUNTIME_CLAIM'); if(strict&&failures.length)process.exit(1);
