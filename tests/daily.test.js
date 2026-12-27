'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {session,projects}=require('../scripts/lib/daily');
const {answer}=require('../scripts/lib/daily-workers');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function fixture(t,execute) {
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'spin-daily-')));
  const home=path.join(root,'profile'), org=path.join(root,'org');
  const registry={projects:{}};
  fs.mkdirSync(org);
  for (const name of ['studio','alpha']) {
    const folder=path.join(root,name);
    fs.mkdirSync(path.join(folder,'.git'),{recursive:true});
    registry.projects[name]={code_path:folder};
  }
  registry.projects.fake={code_path:'../invalid'};
  fs.writeFileSync(path.join(org,'OMP_HARNESS.json'),JSON.stringify(registry));
  const app=session({home,org,execute});
  t.after(()=>{app.close();fs.rmSync(root,{recursive:true,force:true});});
  const call=(op,fields)=>app.command({op,...fields});
  const capture=text=>call('capture',{text,project:'auto'}).selected;
  const run=id=>call('run',{id,writer:'omp',reviewer:'codex',preview:JSON.stringify(call('brief',{id}).packet)});
  call('routing',{policy:{allowOMP:true}});
  await app.probe(async()=>['omp','codex'].map(key=>({key,ready:true})));
  return {app,home,org,call,capture,run};
}
test('read-only registry, ambiguity, scoped pins, manual handoffs and restart',async t=>{
  const {app,home,org,call,capture}=await fixture(t);
  assert.equal(projects(org).length,2);
  const note=capture('Studio has a deadline');
  assert.equal(capture('Studio has a deadline'),note);
  call('update',{id:note,pin:true});
  const a=capture('Studio pitch'), b=capture('alpha pitch'), c=capture('alpha and studio');
  assert.deepEqual(call('brief',{id:a}).packet.notes,['Studio has a deadline']);
  assert.deepEqual(call('brief',{id:b}).packet.notes,[]);
  assert.equal(call('brief',{id:c}).packet.project,'Inbox');
  call('handoff',{id:b,to:'Cursor'});
  call('return',{id:b,text:'Ready to check'});
  assert.throws(()=>call('update',{id:b,project:'spin-studio'}));
  app.close();
  const restored=session({home,org});
  assert.equal(restored.status().cards.find(x=>x.id===b).result,'Ready to check');
  assert.equal(fs.statSync(path.join(home,'daily.json')).mode&0o777,0o600);
  restored.close();
});
test('queue runs one turn at a time, revises once, checks evidence and stores real receipts',async t=>{
  const outputs=['v1','REVISE\nMissing price scope.','v2','PASS\nScope explicit.','v3','PASS\nMeets brief.'];
  const calls=[];
  const {app,home,call,capture,run}=await fixture(t,async (provider,prompt)=>{
    calls.push({provider,prompt}); return outputs.shift();
  });
  const a=capture('Studio proposal'),b=capture('Alpha check');
  call('pause',{pause:true});run(a); run(b); await tick();
  assert.equal(calls.length,0);
  assert.throws(()=>run(a));
  call('pause',{pause:false});
  for (let i=0;i<10;i++) await tick();
  assert.deepEqual(calls.map(x=>x.provider),['omp','codex','omp','codex','omp','codex']);
  assert.match(calls[2].prompt,/Missing price/);
  assert.doesNotMatch(calls[4].prompt,/Studio proposal/);
  assert.equal(app.status().used,6);
  assert.ok(app.status().cards.every(x=>x.status==='review'));
  const m=call('history',{id:a}).missions[0];
  assert.equal(m.draft,'v2');
  assert.equal(app.status().cards.find(c=>c.id===a).reviewRound,2);
  assert.equal(m.accepted_hash,m.history[3].hash);
  for(const j of m.history) {
    const outcome=JSON.parse(fs.readFileSync(path.join(home,'org/jobs',j.job+'.outcome.json')));
    assert.equal(outcome.draft_hash,j.hash);
  }
});
test('a capped rewrite can be corrected locally without overwriting review evidence or using another start',async t=>{
  const prompts=[];
  const {app,home,org,call,capture,run}=await fixture(t,async (provider,input)=>{
    prompts.push(input);
    return prompts.length===1?'First sentence. Second sentence.':'REVISE\nUse only one sentence.';
  });
  call('limit',{limit:2});
  const id=capture('Studio needs one sentence. Return only the tip.');
  run(id);
  for(let i=0;i<6;i++)await tick();
  assert.equal(prompts.length,2);
  for (const prompt of prompts) {
    assert.match(prompt,/explicit length, format and output-only requirements/);
    assert.match(JSON.parse(prompt.split('\n').at(-1)).brief.acceptance,/Return only the requested content/);
  }
  const card=app.status().cards[0], {mission,draft}=card;
  assert.equal(card.status,'blocked');
  assert.match(card.reason,/rewrite and review need two/);
  assert.equal(card.round,2);
  assert.equal(card.reviewRound,1);
  const before=call('history',{id}).missions;
  const text='Select a project to see its recent commits.';
  assert.throws(()=>call('correct',{id,mission:'stale',text}),/Reopen/);
  assert.throws(()=>call('correct',{id,mission,text:draft}),/Make a correction/);
  const saved=call('correct',{id,mission,text}).cards[0];
  assert.equal(saved.localEdit,true);
  assert.equal(saved.result,text);
  assert.equal(saved.status,'review');
  assert.equal(saved.phase,'blocked');
  assert.deepEqual(call('history',{id}).missions,before);
  assert.throws(()=>call('correct',{id,mission,text:'Replacement'}),/Reopen/);
  assert.equal(call('previewPlan',{items:[{text:'Make a heading',parent:id,project:card.project}]})[0].packet.lastReturn,text);
  app.close();
  const restored=session({home,org,execute:async()=>assert.fail('Do not relaunch')});
  t.after(()=>restored.close());
  const [reopened]=restored.status().cards;
  assert.equal(reopened.reviewRound,1);
  assert.equal(reopened.result,text);
  assert.equal(reopened.draft,draft);
  restored.command({op:'return',id,text:'Subsequent reply'});
  assert.equal(restored.status().cards[0].localEdit,false);
  assert.equal(restored.command({op:'history',id}).previousReturns[0].localEdit,true);
  assert.equal(restored.status().used,2);
});
test('preview check, malformed output, retry, limit and double rejection fail closed',async t=>{
  assert.throws(()=>answer('qa','Looks good'));
  const outputs=['v1','REVISE\nno','v2','REVISE\nstill no','v3'];
  const {call,capture,run,app}=await fixture(t,async()=>outputs.shift());
  const id=capture('Alpha task');
  assert.throws(()=>call('run',{id,writer:'omp',reviewer:'codex',preview:'stale'}));
  run(id);
  for (let i=0;i<6;i++) await tick();
  assert.match(app.status().cards[0].reason,/revision limit/);
  call('limit',{limit:5});
  assert.throws(()=>run(id),/starts/);
  assert.equal(app.status().used,4);
  call('limit',{limit:6}); call('pause',{pause:true}); run(id);
  call('limit',{limit:5}); call('pause',{pause:false}); await tick();await tick();
  assert.equal(app.status().used,5);
  assert.match(app.status().cards[0].reason,/limit/);
  assert.throws(()=>run(id));
});
test('stop ignores late responses and a restart never replays queued work',async t=>{
  let finish;
  const {call,capture,run,app,home,org}=await fixture(t,()=>new Promise(resolve=>{finish=resolve;}));
  const id=capture('First');
  run(id); await tick();
  call('stop',{id}); finish('stale draft'); await tick();
  assert.equal(app.status().cards[0].draft,undefined);
  call('pause',{pause:true}); run(id); app.close();
  const next=session({home,org});
  assert.equal(next.status().cards[0].status,'blocked');
  assert.match(next.status().cards[0].reason,/Interrupted/);
  assert.equal(next.status().used,1);next.close();
});

test('owner overview is bounded, returns stay local, and floor context is opt-in',async t=>{
  const {call,capture,org}=await fixture(t);
  const dir=path.join(org,'projects','alpha');
  fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,'STATE.json'),'{"status":"planning","next_action":"inspect"}');
  fs.writeFileSync(path.join(dir,'WORKSPACE_HANDOFF.md'),'private reference');
  const id=capture('Alpha brief');
  assert.equal(call('floor',{project:'spin-alpha'}).handoff,'private reference');
  assert.equal(call('brief',{id}).packet.reference,undefined);
  const snapshot=call('context',{id});
  call('update',{id,reference:JSON.stringify(snapshot)});
  assert.match(call('brief',{id}).packet.reference,/private reference/);
  call('return',{id,text:'First private return'});
  call('return',{id,text:'Second private return'});
  assert.equal(call('history',{id}).previousReturns[0].text,'First private return');
  for (let i=0;i<12;i++) call('return',{id:capture('Task '+i),text:'Untrusted project content'});
  const brief=call('owner');
  assert.equal(brief.needReview,13);
  assert.equal(brief.decisions.length,8);
  assert.doesNotMatch(JSON.stringify(brief),/private|Untrusted/);
  assert.throws(()=>call('floor',{project:'../alpha'}));
});
test('an unavailable provider does not consume a start or switch accounts',async t=>{
  const {app,capture,run,call}=await fixture(t,async()=>{throw Error('offline');});
  const id=capture('Alpha proposal');
  await app.probe(async()=>[{key:'omp',ready:false},{key:'codex',ready:true}]);
  assert.throws(()=>run(id),/availability/);
  assert.equal(app.status().used,0);
  await app.probe(async()=>[{key:'omp',ready:true},{key:'codex',ready:true}]);
  run(id);await tick();await tick();
  const result=call('state');
  assert.equal(result.cards[0].reason,'offline');
  assert.equal(result.used,1);
  assert.equal(result.cards[0].status,'blocked');
});

test('route preview is local, matches capture and asks about ambiguous projects',async t=>{
  const {call,capture}=await fixture(t);
  assert.equal(call('suggest',{text:'Studio home page'}),'spin-studio');
  assert.equal(call('suggest',{text:'Alpha and Studio'}),'');
  assert.equal(call('suggest',{text:'Unassigned'}),'');
  assert.throws(()=>call('suggest',{text:'X'.repeat(24001)}),/24000/);
  assert.equal(call('state').cards.length,0);
  capture('Studio home page');
  assert.equal(call('state').cards[0].project,call('suggest',{text:'Studio home page'}));
  assert.equal(call('state').used,0);
});

test('connection setup uses fixed argument lists with no API key or prompt input',()=>{
  const {setupPlan}=require('../scripts/lib/daily-workers');
  const files={codex:'/app with spaces/codex',claude:'/test/claude',omp:'/test/omp'};
  assert.deepEqual(setupPlan('codex',files),{file:files.codex,args:['login']});
  assert.deepEqual(setupPlan('claude',files),{file:files.claude,args:['auth','login','--claudeai']});
  const omp=setupPlan('omp',files);
  assert.equal(omp.file,files.omp);
  assert.ok(omp.args.includes('--no-extensions') && omp.args.includes('--no-tools'));
  assert.ok(!omp.args.includes('-p'));
  for(const key of ['unknown','__proto__','constructor','../omp','codex --with-api-key','claude; echo','']) {
    assert.throws(()=>setupPlan(key,files),/unavailable/);
  }
  assert.throws(()=>setupPlan('claude',{}),/unavailable/);
});

test('status refresh leaves the queue and selected projects untouched',async t=>{
  const {app,call,capture}=await fixture(t);
  const id=capture('Studio handoff');
  call('handoff',{id,to:'ChatGPT'});
  const before=app.status();
  const after=await app.probe(async()=>[{key:'claude',installed:true,ready:false}]);
  assert.deepEqual(after.cards,before.cards);
  assert.deepEqual(after.projects,before.projects);
  assert.equal(after.used,0);
  assert.throws(()=>call('connect',{id,key:'claude'}),/Unknown command/);
  assert.equal(call('state').cards[0].status,'waiting');
});

const preview=(call,request)=>({
  ...request,writer:'codex',reviewer:'codex',
  preview:JSON.stringify(call('previewPlan',request).map(row=>row.packet))
});
const twoProjects='Studio needs a waitlist launch note, and for Alpha draft a 3-line welcome email.';
test('scoped project brief separates historical reports, optional documents and advice',async t=>{
  const {call,org,app}=await fixture(t);
  const base=path.join(org,'projects','alpha'),project='spin-alpha';
  fs.mkdirSync(base,{recursive:true});
  fs.writeFileSync(path.join(base,'STATE.json'),JSON.stringify({project:'alpha',status:'Past finding',
    updated_at:'2025-01-01',primary_goal:'Whittle the backlog',next_action:'Check outstanding requests'}));
  const doc=path.join(base,'WORKSPACE_HANDOFF.md');
  fs.writeFileSync(doc,'Selected document');
  fs.writeFileSync(path.join(base,'RECEIPTS.md'),'Unselected data');
  fs.symlinkSync(doc,path.join(org,'..','alpha','SPIN.md'));
  const {items,eligible}=call('priorities');
  assert.equal(eligible,1);
  assert.equal(items[0].project,project);
  assert.match(items[0].text,/historical/);
  assert.doesNotMatch(preview(call,{items}).preview,/Selected document|Unselected data/);
  const keys=['handoff'], {version,reference}=call('department',{project,keys});
  assert.match(reference,/Selected document/);
  assert.doesNotMatch(reference,/Unselected data/);
  assert.throws(()=>call('department',{project,keys:['guide']}),/Cannot read/);
  const question='Where do I start?';
  assert.doesNotMatch(call('advicePreview',{question}).prompt,/Past finding/);
  const advice=call('advicePreview',{question,includeReports:true});
  assert.match(advice.prompt,/Past finding/);
  assert.doesNotMatch(advice.prompt,/Selected document|Unselected data/);
  const request=preview(call,{items:[{project,text:'Summarize the evidence',contextRequest:{project,keys,version}}]});
  fs.writeFileSync(doc,'New evidence');
  assert.throws(()=>call('commitPlan',{...request,action:'start'}),/information changed/);
  assert.equal(app.status().used,0);
});
test('approved excerpt transfers only that passage and the destination context to both workers',async t=>{
  const prompts=[];
  const {call,capture}=await fixture(t,async (_,input)=>{
    prompts.push(input);
    return prompts.length===1?'Draft idea':'PASS\nGood.';
  });
  for(const text of ['Studio source secret','Alpha target pin'])call('update',{id:capture(text),pin:true});
  const id=capture('Studio deliverable');
  call('return',{id,text:'Internal detail. Shared constraint. Private detail.'});
  assert.throws(()=>call('transfer',{id}),/mark the returned work/);
  call('close',{id,done:true});
  const {version}=call('transfer',{id}), to='spin-alpha';
  const task=excerpt=>({items:[{text:'Plan around the constraint',project:to,transfer:{id,version,to,excerpt}}]});
  assert.throws(()=>preview(call,task('Invented constraint')),/does not match/);
  const request=preview(call,task('Shared constraint.'));
  call('commitPlan',{...request,action:'start'});
  for(let i=0;i<5;i++)await tick();
  assert.equal(prompts.length,2);
  for(const input of prompts){
    assert.match(input,/Shared constraint/);
    assert.match(input,/Alpha target pin/);
    assert.doesNotMatch(input,/source secret|Internal detail|Private detail|Studio deliverable/);
  }
});
test('registered floor honors STOP and requires a matching outcome and receipt before returning evidence',async t=>{
  const {org,call,app}=await fixture(t);
  const config=path.join(org,'OMP_HARNESS.json'),project='spin-alpha';
  const registry=JSON.parse(fs.readFileSync(config));
  registry.projects.alpha.allowed_job_types=['read-only-worker'];
  fs.writeFileSync(config,JSON.stringify(registry));
  const runs=path.join(org,'ceo','runs'),queue=path.join(org,'AGENT_QUEUE.json');
  fs.mkdirSync(runs,{recursive:true});
  const stop=path.join(runs,'STOP');
  fs.writeFileSync(stop,'');
  fs.writeFileSync(queue,'{"jobs":[]}');
  const request=()=>call('requestReport',{project,version:call('department',{project}).requestVersion});
  assert.throws(request,/paused/);
  assert.equal(app.status().used,0);
  fs.unlinkSync(stop);
  const {id}=request();
  const q=JSON.parse(fs.readFileSync(queue));
  assert.equal(q.jobs.length,1);
  assert.equal(q.jobs[0].id,id);
  assert.throws(request,/idle/);
  const proof='jobs/'+id+'.outcome.json';
  Object.assign(q.jobs[0],{status:'completed',completed_at:new Date().toISOString(),terminal_outcome:'org/'+proof});
  fs.writeFileSync(queue,JSON.stringify(q));
  fs.mkdirSync(path.join(org,'jobs'),{recursive:true});
  fs.mkdirSync(path.join(org,'projects','alpha'),{recursive:true});
  fs.writeFileSync(path.join(org,'projects','alpha','RECEIPTS.md'),'SPIN-Report '+id+': Handoff ready\nQueue-Outcome: '+id+' COMPLETED\n');
  assert.doesNotMatch(call('department',{project}).summary,/Handoff ready/);
  fs.writeFileSync(path.join(org,proof),JSON.stringify({version:1,job_id:id,outcome:'completed',detail:'Status returned.'}));
  assert.match(call('department',{project}).summary,/Handoff ready/);
});
test('Navigator answers locally, matches full names and asks for separation on comparisons',async t=>{
  const {call,app}=await fixture(t);
  const ask=text=>call('ask',{text,project:'auto'});
  assert.deepEqual(ask('get me an update on Studio'),{mode:'answer',info:'updates',focus:['spin-studio']});
  assert.deepEqual(ask('What did we decide about Alpha?'),{mode:'answer',info:'memory',focus:['spin-alpha']});
  assert.equal(ask('what needs me?').info,'attention');
  assert.equal(ask('What’s next?').info,'overview');
  assert.equal(ask('Draft an alphabet guide').items[0].project,'');
  const mixed=ask('Compare Studio and Alpha milestones');
  assert.equal(mixed.items.length,1);
  assert.throws(()=>call('previewPlan',mixed),/multiple projects/);
  assert.equal(app.status().cards.length,0);
  assert.equal(app.status().used,0);
});
test('one request yields two separately scoped reviews and one saved plan',async t=>{
  const sent=[],outputs=['Studio copy','PASS\nMentions waitlist','Alpha copy','PASS\nThree lines'];
  const {app,call,capture}=await fixture(t,async(provider,input)=>{sent.push(input);return outputs.shift();});
  call('update',{id:capture('Studio wants Monday'),pin:true});
  call('update',{id:capture('Alpha wants Friday'),pin:true});
  const request=preview(call,call('ask',{text:twoProjects,project:'auto'}));
  assert.deepEqual(JSON.parse(request.preview).map(p=>p.notes),[['Studio wants Monday'],['Alpha wants Friday']]);
  const id=call('commitPlan',{...request,action:'save'}).selected;
  const group=app.status().cards.find(c=>c.id===id).group;
  assert.ok(group);
  assert.equal(app.status().used,0);
  assert.throws(()=>call('commitPlan',{...request,action:'save'}),/Already saved/);
  call('commitPlan',{...preview(call,{group}),action:'start'});
  for(let i=0;i<10;i++) await tick();
  assert.equal(sent.length,4);
  assert.equal(app.status().used,4);
  for(const msg of sent.slice(0,2)){assert.match(msg,/Monday/);assert.doesNotMatch(msg,/Alpha|Friday/);}
  for(const msg of sent.slice(2)){assert.match(msg,/Friday/);assert.doesNotMatch(msg,/Studio|Monday/);}
  const ready=app.status().cards.filter(c=>c.group===group);
  assert.deepEqual(ready.map(c=>c.position).sort(),[1,2]);
  assert.ok(ready.every(c=>c.status==='review'));
  assert.throws(()=>call('previewPlan',{group}),/No open tasks/);
});
test('stale previews, insufficient starts and mismatched targets never dispatch part of a plan',async t=>{
  const {call,app,capture}=await fixture(t);
  const req=call('ask',{text:twoProjects});
  const stale=preview(call,req);
  call('update',{id:capture('Alpha requires approval'),pin:true});
  assert.throws(()=>call('commitPlan',{...stale,action:'start'}),/Context changed/);
  call('limit',{limit:3});
  assert.throws(()=>call('commitPlan',{...preview(call,req),action:'start'}),/Not enough starts/);
  assert.throws(()=>call('previewPlan',{items:[{text:'Studio note',project:'spin-alpha'}]}),/destination differ/);
  assert.throws(()=>call('previewPlan',{items:[req.items[0],req.items[0]]}),/repeats/);
  assert.equal(app.status().cards.length,1);
  assert.equal(app.status().used,0);
});
test('saved plans recheck their open tasks before launch',async t=>{
  const {app,call}=await fixture(t);
  const req=call('ask',{text:twoProjects});
  call('commitPlan',{...preview(call,req),action:'save'});
  const {id,group}=app.status().cards[0];
  const stale=preview(call,{group});
  call('update',{id,pin:true});
  assert.throws(()=>call('commitPlan',{...stale,action:'start'}),/Plan changed/);
  assert.equal(call('previewPlan',{group}).length,1);
  assert.equal(app.status().used,0);
});
test('a follow-up carries the previous return only in its original project',async t=>{
  const {app,call,capture}=await fixture(t);
  const parent=capture('Alpha introduction');
  call('return',{id:parent,text:'Private draft'});
  const follow=project=>({items:[{text:'Make it shorter',parent,project}]});
  assert.throws(()=>preview(call,follow('spin-studio')),/original project/);
  const req=preview(call,follow('spin-alpha'));
  const id=call('commitPlan',{...req,action:'save'}).selected;
  assert.equal(call('brief',{id}).packet.lastReturn,'Private draft');
  assert.throws(()=>call('update',{id,project:'spin-studio'}),/separate handoff/);
  assert.equal(app.status().cards.find(c=>c.id===id).prior,undefined);
});
test('only a connected checkout can supply up to four local commit subjects',async t=>{
  const {app,home,call}=await fixture(t);
  await assert.rejects(app.commits('/tmp'),/connected project/);
  const dir=fs.mkdtempSync(path.join(home,'news-'));
  const id=call('folder',{dir}).selected;
  assert.match((await app.commits(id)).message,/repository root/);
  const git=(...args)=>require('node:child_process').execFileSync('git',['-c','user.name=Fixture','-c','user.email=test@example.org','-c','commit.gpgsign=false','-c','core.hooksPath=/dev/null',...args],{cwd:dir});
  git('init','-q');
  for(let i=0;i<5;i++) git('commit','--allow-empty','-qm','Note '+i,'-m','Excluded body');
  const {log}=await app.commits(id);
  assert.equal(log.length,4);
  assert.match(log[0],/Note 4$/);
  assert.doesNotMatch(log.join(' '),/Excluded body|Note 0/);
  assert.equal(app.status().used,0);
});
test('account probes distinguish subscriptions from API credentials',async t=>{
  const {home}=await fixture(t);
  const {probe}=require('../scripts/lib/daily-workers');
  for (const ready of [false,true]){
    const claude=path.join(home,'claude'),codex=path.join(home,'codex');
    fs.writeFileSync(claude,`#!/bin/sh\necho '{"loggedIn":true,"authMethod":"${ready?'claude.ai':'api_key'}"}'\n`,{mode:0o700});
    fs.writeFileSync(codex,`#!/bin/sh\necho "Logged in using ${ready?'ChatGPT':'an API key'}"\n`,{mode:0o700});
    const list=await probe(home,{claude,codex});
    assert.deepEqual(list.map(x=>x.ready),[ready,ready]);
  }
});

test('Claude account checks ignore CLI warnings and distinguish failed checks from logout',async t=>{
  const {home}=await fixture(t);
  const {probe}=require('../scripts/lib/daily-workers');
  const claude=path.join(home,'claude');
  const check=async lines=>{
    fs.writeFileSync(claude,'#!/bin/sh\nif [ "$1" = --version ]; then echo 2.1.0; exit 0; fi\n'+lines+'\n',{mode:0o700});
    return (await probe(home,{claude}))[0];
  };
  assert.ok((await check(`echo 'update available' >&2\necho '{"loggedIn":true,"authMethod":"claude.ai"}'`)).ready);
  assert.equal((await check(`echo '{"loggedIn":false}'\nexit 1`)).detail,'Sign-in needed');
  assert.equal((await check('exit 2')).detail,'CLI check failed');
  assert.equal((await check(`echo '{"loggedIn":true,"authMethod":"claude.ai"}'\nexit 2`)).ready,false);
});
test('failure messages classify unsuccessful output without exposing its contents',()=>{
  const {runnerError}=require('../scripts/lib/daily-workers');
  for (const [hint,expected] of [['Connection error',/network/],['usage limit',/Claude Code limit/],
    ['Permission denied',/Local access/],['Invalid API key',/Sign in/],['unknown option',/CLI version/],['other',/exit 1/]]){
    const result=runnerError('claude',hint+' private-test-marker',1).message;
    assert.match(result,expected);
    assert.ok(!result.includes('private-test-marker'));
  }
  assert.match(runnerError('codex','',0).message,/empty reply/);
});

test('a session limit blocks only affected teams and never spends a start on a doomed review',async t=>{
  const {runnerError}=require('../scripts/lib/daily-workers');
  const limit=runnerError('codex','You’ve hit your session limit · resets 10:30pm (private-test-marker)',1);
  assert.equal(limit.message,'Codex limit reached. The provider reports a reset at 10:30 PM.');
  const sent=[];
  const {app,capture,call}=await fixture(t,async(provider,input)=>{
    sent.push(provider);
    if(provider==='codex') throw limit;
    return input.includes('internal reviewer')?'PASS\nGood coverage.':'Draft';
  });
  call('pause',{pause:true});
  const req=preview(call,call('ask',{text:twoProjects}));
  call('commitPlan',{...req,action:'start'});
  const group=app.status().cards[0].group;
  for(const [text,reviewer] of [['Needs a reviewer','codex'],['Unaffected team','omp']]){
    const id=capture(text);
    call('run',{id,writer:'omp',reviewer,preview:JSON.stringify(call('brief',{id}).packet)});
  }
  call('pause',{pause:false});
  for(let i=0;i<9;i++) await tick();
  assert.deepEqual(sent,['codex','omp','omp']);
  assert.equal(app.status().used,3);
  assert.equal(app.status().cards.filter(c=>c.status==='blocked'&&c.limitRunner==='codex').length,3);
  assert.equal(app.status().cards.filter(c=>c.reason?.startsWith('Not started.')).length,2);
  assert.equal(app.status().cards.find(c=>c.text==='Unaffected team').status,'review');
  assert.doesNotMatch(JSON.stringify(app.status()),/private-test-marker/);
  const retry=preview(call,{group});
  assert.equal(JSON.parse(retry.preview).length,2);
  call('commitPlan',{...retry,action:'start',writer:'omp',reviewer:'omp'});
  for(let i=0;i<9;i++)await tick();
  assert.ok(app.status().cards.filter(c=>c.group===group).every(c=>c.status==='review'&&!c.limitRunner));
  assert.equal(app.status().used,7);
});
test('a blocked review keeps the draft and its evidence available for inspection',async t=>{
  const {runnerError}=require('../scripts/lib/daily-workers');
  const {app,call,capture,run}=await fixture(t,async(provider)=>{
    if(provider==='codex') throw runnerError(provider,'Weekly limit reached',1);
    return 'Completed writer draft';
  });
  const id=capture('Draft only');run(id);
  for(let i=0;i<6;i++) await tick();
  const card=app.status().cards.find(c=>c.id===id);
  assert.equal(card.draft,'Completed writer draft');
  assert.equal(card.status,'blocked');
  assert.equal(card.limitRunner,'codex');
  assert.equal(call('history',{id}).missions[0].history.length,2);
  assert.equal(app.status().used,2);
});
test('startup reads the project map without probing each folder, then checks access on demand',async t=>{
  const {call,app,org,home}=await fixture(t);
  const registry=path.join(org,'OMP_HARNESS.json');
  const p=JSON.parse(fs.readFileSync(registry));
  p.projects.archive={code_path:path.join(home,'not-mounted')};
  p.projects.root={code_path:'/'};
  fs.writeFileSync(registry,JSON.stringify(p));
  const {projects:rows}=call('refresh');
  assert.ok(rows.some(row=>row.id==='spin-archive'));
  assert.ok(!rows.some(row=>row.id==='spin-root'||row.id==='spin-fake'));
  assert.match((await app.commits('spin-archive')).message,/folder is missing/);
  assert.equal(app.status().used,0);
});

test('retry can use the exact saved draft for one start and retains the failed review in history',async t=>{
  const {runnerError}=require('../scripts/lib/daily-workers');
  const sent=[];
  const {app,call,capture,run}=await fixture(t,async(provider,input)=>{
    sent.push([provider,input]);
    if (sent.length===1) return 'First draft';
    if (sent.length===2) throw runnerError('codex','session limit',1);
    return 'PASS\nThe original draft meets the objective.';
  });
  const id=capture('Studio message');
  call('limit',{limit:3});
  run(id);for(let i=0;i<5;i++)await tick();
  const brief=call('brief',{id}).packet;
  assert.equal(brief.reviewDraft,'First draft');
  call('pause',{pause:true});
  call('run',{id,writer:'omp',reviewer:'omp',preview:JSON.stringify(brief)});
  assert.equal(app.status().reserved,1);
  call('pause',{pause:false});for(let i=0;i<6;i++)await tick();
  assert.equal(sent.length,3);
  assert.match(sent[2][1],/internal reviewer/);
  assert.equal(sent[2][1].match(/First draft/g).length,1);
  assert.equal(app.status().cards[0].status,'review');
  const [mission]=call('history',{id}).missions;
  assert.deepEqual(mission.history.map(row=>row.status),['completed','blocked','completed']);
  assert.equal(mission.accepted_hash,mission.history[0].hash);
  assert.equal(mission.accepted_hash,mission.history[2].hash);
});
test('a changed note requires a new preview and invalidates the shortcut to review',async t=>{
  const {runnerError}=require('../scripts/lib/daily-workers');
  const {app,call,capture,run}=await fixture(t,async provider=>{
    if(provider==='codex') throw runnerError(provider,'usage limit',1);
    return 'Earlier draft';
  });
  const id=capture('Studio description');
  run(id);for(let i=0;i<5;i++)await tick();
  const preview=JSON.stringify(call('brief',{id}).packet);
  call('update',{id:capture('Studio constraint'),pin:true});
  assert.throws(()=>call('run',{id,writer:'omp',reviewer:'omp',preview}),/Context changed/);
  assert.equal(call('brief',{id}).packet.reviewDraft,undefined);
  assert.equal(app.status().used,2);
});
test('missing evidence blocks retry even if a previously displayed preview matches',async t=>{
  const {runnerError}=require('../scripts/lib/daily-workers');
  const {app,home,call,capture,run}=await fixture(t,async provider=>{
    if(provider==='codex') throw runnerError(provider,'session limit',1);
    return 'Earlier draft';
  });
  const id=capture('Alpha message');run(id);
  for(let i=0;i<5;i++)await tick();
  const preview=JSON.stringify(call('brief',{id}).packet);
  const writer=call('history',{id}).missions[0].history[0].job;
  fs.unlinkSync(path.join(home,'org/jobs',writer+'.outcome.json'));
  assert.throws(()=>call('run',{id,writer:'omp',reviewer:'omp',preview}),/evidence changed/);
  assert.equal(app.status().used,2);
});

test('Navigator remembers acknowledgments, rejects a stale snapshot and only shares a goal with its project',async t=>{
  const {app,call,capture,home,org}=await fixture(t);
  assert.equal(call('navigator').changed,0);
  const alpha=capture('Alpha raw objective'),studio=capture('Studio raw objective');
  call('direction',{project:'spin-alpha',goal:'Prioritize onboarding'});
  assert.equal(call('brief',{id:alpha}).packet.goal,'Prioritize onboarding');
  assert.equal(call('brief',{id:studio}).packet.goal,undefined);
  const snap=call('navigator');
  assert.equal(snap.changed,2);
  assert.doesNotMatch(JSON.stringify(snap),/raw objective|spin-daily-/);
  call('update',{id:studio,star:true});
  assert.throws(()=>call('seen',{version:snap.version}),/Work changed/);
  call('seen',{version:call('navigator').version});
  app.close();
  const restored=session({home,org});
  t.after(()=>restored.close());
  assert.equal(restored.command({op:'navigator'}).changed,0);
  restored.command({op:'return',id:alpha,text:'Private handoff'});
  const next=restored.command({op:'navigator'});
  assert.equal(next.changed,1);
  assert.equal(next.rows[0].target,alpha);
  assert.equal(next.rows[0].action,'review');
  assert.equal(next.rows[0].goal,'Prioritize onboarding');
  assert.equal(restored.status().used,0);
});
test('floor signals are local, deduplicated and notice replacement jobs even at constant counts',async t=>{
  const {app,call,org}=await fixture(t);
  const write=(id,at)=>fs.writeFileSync(path.join(org,'AGENT_QUEUE.json'),JSON.stringify({
    jobs:[{id,project_id:'alpha',status:'failed',updated_at:at,result:'RECEIPT BODY'}]}));
  write('a',1);
  assert.equal(call('monitor').navigator.changed,1);
  assert.equal(call('navigator').rows[0].action,'floor');
  call('seen',{version:call('navigator').version});
  write('a',2);
  assert.equal(call('monitor'),null);
  write('b',3);
  assert.equal(call('monitor').navigator.changed,1);
  assert.doesNotMatch(call('advicePreview',{question:'What now?'}).prompt,/RECEIPT BODY/);
  assert.equal(app.status().used,0);
});
test('the entire advisor prompt stays under 8 KiB even across 250 large project summaries',()=>{
  const {monitor,preview}=require('../scripts/lib/daily-navigator');
  const rows=Array.from({length:250},(_,i)=>({id:'id'+i,name:'Team '+i+'🗺'.repeat(90),dir:'/private/path'}));
  const goals=Object.fromEntries(rows.map(r=>[r.id,'🧭'.repeat(89)]));
  const snap=monitor(rows,[],{},goals);
  const packet=preview(snap,'What should I prioritize?');
  assert.equal(packet.total,250);assert.ok(packet.included>0&&packet.included<250);
  assert.equal(packet.bytes,Buffer.byteLength(packet.prompt));assert.ok(packet.bytes<=8192);
  assert.doesNotMatch(packet.prompt,/private|Team 249/);
  const tail=preview(snap,'What next?','id249');
  assert.equal(tail.total,1);assert.match(tail.prompt,/Team 249/);
  assert.throws(()=>preview(snap,'What next?','invalid'),/Choose/);
});
test('advice uses the exact preview and a single start, never forwards raw context or executes replies',async t=>{
  const sent=[];
  const {app,call,capture}=await fixture(t,async(provider,input)=>{sent.push([provider,input]);return 'Queue an external deployment.';});
  const note=capture('Alpha SECRET PIN');
  call('update',{id:note,pin:true});
  const id=capture('Alpha SECRET OBJECTIVE');
  call('return',{id,text:'SECRET RESULT'});
  call('direction',{project:'spin-studio',goal:'OTHER PROJECT'});
  call('direction',{project:'spin-alpha',goal:'Public priority'});
  const args={provider:'codex',project:'spin-alpha',question:'What to focus on?'};
  const old=call('advicePreview',args);
  call('update',{id,star:true});
  await assert.rejects(app.advise({...args,version:old.version}),/summary changed/);
  const {version,prompt}=call('advicePreview',args);
  assert.match(prompt,/Public priority/);assert.doesNotMatch(prompt,/SECRET|OTHER PROJECT|studio|spin-daily-/);
  await assert.rejects(app.advise({...args,version,provider:'omp'}),/signed-in/);
  call('limit',{limit:1});
  await app.advise({...args,version});
  assert.deepEqual(sent,[['codex',prompt]]);
  assert.equal(call('navigator').advice.text,'Queue an external deployment.');
  assert.equal(app.status().used,1);
  assert.equal(app.status().cards.length,2);
  assert.doesNotMatch(JSON.stringify(call('brief',{id})),/deployment/);
  await assert.rejects(app.advise({...args,version}),/limit/);
});
test('a stopped recommendation discards late output and cannot run alongside a second advisor',async t=>{
  let finish;
  const {app,call,capture}=await fixture(t,async()=>new Promise(resolve=>{finish=resolve;}));
  capture('Alpha project');
  const question='Plan today';
  const r={provider:'codex',question,version:call('advicePreview',{question}).version};
  const p=app.advise(r);
  await assert.rejects(app.advise(r),/idle/);
  call('stopAdvice');finish('Late answer');
  await assert.rejects(p,/stopped/);
  assert.equal(call('navigator').advice,undefined);
  assert.equal(app.status().used,1);
});
test('opt-in filing closes verified drafts and leaves failures for the owner',async t=>{
  const outputs=['Studio text','PASS\nMatches objective.','Alpha text','No evidence'];
  const {app,call}=await fixture(t,async()=>outputs.shift());
  const req=preview(call,call('ask',{text:twoProjects}));
  call('commitPlan',{...req,action:'start',autoFile:true});
  for(let i=0;i<12;i++)await tick();
  const studio=app.status().cards.find(c=>c.project==='spin-studio');
  assert.equal(studio.status,'done');assert.equal(studio.filed,true);
  assert.equal(studio.phase,'accepted');
  assert.equal(call('owner').needReview,1);
  assert.equal(call('navigator').rows.find(r=>r.id==='spin-studio').counts.filed,1);
  assert.equal(app.status().cards.find(c=>c.project==='spin-alpha').status,'blocked');
  call('close',{id:studio.id,done:false});
  assert.equal(app.status().cards.find(c=>c.id===studio.id).filed,undefined);
});
test('passing drafts still need the owner when a goal changes or a writer receipt disappears',async t=>{
  for(const change of ['goal','evidence']) {
    let release;
    const {app,call,capture,home}=await fixture(t,async(provider,input)=>input.includes('internal reviewer')?new Promise(resolve=>{release=resolve;}):'The draft');
    const id=capture('Alpha task');
    call('run',{id,writer:'codex',reviewer:'codex',preview:JSON.stringify(call('brief',{id}).packet),autoFile:true});
    for(let i=0;i<6;i++)await tick();
    if(change==='goal')call('direction',{project:'spin-alpha',goal:'A different direction'});
    else {
      const writer=call('history',{id}).missions[0].history[0].job;
      fs.unlinkSync(path.join(home,'org/jobs',writer+'.outcome.json'));
    }
    release('PASS\nChecked it.');
    for(let i=0;i<6;i++)await tick();
    assert.equal(app.status().cards[0].status,'review');
    assert.equal(app.status().cards[0].filed,undefined);
  }
});

test('account routing plans different teams, preserves drafts at quota and holds a provider until released',async t=>{
  const {runnerError}=require('../scripts/lib/daily-workers');
  const sent=[];
  const {app,call}=await fixture(t,async(provider,input)=>{
    sent.push([provider,JSON.parse(input.split('\n').at(-1))]);
    if(sent.length===2)throw runnerError('claude','Session limit reached. Resets 7pm',1);
    return input.includes('internal reviewer')?'PASS\nEvidence matches.':'Draft for '+sent.at(-1)[1].brief.project;
  });
  await app.probe(async()=>['omp','codex','claude','grok'].map(key=>({key,ready:true})));
  call('routing',{policy:{handoff:true}});
  const steps={items:[{text:'Fix the Alpha API bug',project:'spin-alpha'},{text:'Draft the Studio email',project:'spin-studio'}]};
  const teams=call('previewPlan',steps).map(({route})=>({writer:route.writer,reviewer:route.reviewer,fallback:'pair'}));
  assert.deepEqual(teams.map(r=>[r.writer,r.reviewer]),[['codex','claude'],['claude','codex']]);
  const request={...preview(call,steps),teams,action:'start',autoFile:true};
  assert.throws(()=>call('commitPlan',{...request,teams:[teams[0],{writer:'omp',reviewer:'codex'}]}),/OMP is off/);
  assert.throws(()=>call('commitPlan',{...request,teams:[{...teams[0],fallback:'omp'},teams[1]]}),/backup/);
  assert.equal(app.status().cards.length,0);
  call('commitPlan',request);
  for(let i=0;i<10;i++)await tick();
  assert.deepEqual(sent.map(x=>x[0]),['codex','claude','codex','codex','codex']);
  assert.equal(sent[1][1].draft,'Draft for alpha');
  assert.deepEqual(sent[1][1],sent[2][1]);
  assert.deepEqual(sent.map(x=>x[1].brief.project),['alpha','alpha','alpha','studio','studio']);
  assert.ok(app.status().cards.every(c=>c.status==='review'&&c.switched&&!c.filed));
  assert.deepEqual(app.status().providerStarts,{codex:4,claude:1});
  assert.ok(app.status().holds.claude);
  assert.equal(call('previewPlan',steps)[1].route.writer,'codex');
  call('releaseHold',{key:'claude'});
  assert.equal(call('previewPlan',steps)[1].route.writer,'claude');
  assert.equal(app.status().used,5);
});
test('account routing stops on a second limit, preserves the budget and only hands off computer use manually',async t=>{
  const {runnerError}=require('../scripts/lib/daily-workers');
  const {app,call,capture}=await fixture(t,async provider=>{throw runnerError(provider,'weekly limit reached',1);});
  await app.probe(async()=>['codex','claude','grok'].map(key=>({key,ready:true})));
  call('routing',{policy:{engineering:'grok'}});
  const start=id=>call('run',{id,writer:'grok',reviewer:'codex',fallback:'claude',preview:JSON.stringify(call('brief',{id}).packet)});
  const manual=capture('Use computer use to open the Studio site');
  assert.ok(call('brief',{id:manual}).route.manual);
  assert.throws(()=>start(manual),/explicit Grok Build handoff/);
  const id=capture('Debug the Alpha build');
  assert.equal(call('brief',{id}).route.writer,'grok');
  start(id);for(let i=0;i<6;i++)await tick();
  assert.deepEqual(app.status().providerStarts,{grok:1,claude:1});
  assert.equal(app.status().cards.find(c=>c.id===id).status,'blocked');
  assert.equal(call('history',{id}).missions[0].history.length,2);
  for(const key of ['claude','grok'])call('releaseHold',{key});
  call('limit',{limit:4});
  start(id);for(let i=0;i<5;i++)await tick();
  assert.equal(app.status().used,3);
  assert.equal(app.status().cards.find(c=>c.id===id).status,'blocked');
});
test('Cursor Pro route requires browser auth, tier and exact first-party model before dispatch',async t=>{
  const grok=require('../scripts/lib/daily-grok'),{setupPlan,probe,runnerError}=require('../scripts/lib/daily-workers');
  const {home}=await fixture(t),cli=path.join(home,'cursor-agent');
  assert.deepEqual(setupPlan('grok',{grok:cli}).args,['login']);
  const auth={status:'authenticated',isAuthenticated:true,hasAccessToken:true,hasRefreshToken:true};
  const help='--print --mode ask --sandbox --model --output-format --workspace --trust';
  const models='auto - Auto\ngrok-4.7-fast - Fast\nother - Grok 4.7\ngrok-4.6 - Grok 4.6';
  const read=(status,info,list=models)=>async ([cmd])=>({status:JSON.stringify(status),about:JSON.stringify(info),models:list,'--help':help})[cmd];
  const pro={subscriptionTier:'Pro'};
  for(const cb of [read({...auth,hasApiKey:true},pro),read({...auth,hasRefreshToken:false},pro),
    read(auth,{}),read(auth,{subscriptionTier:'free'}),read(auth,{...pro,additionalUsageEnabled:true}),
    read(auth,pro,'auto - Auto\ngrok-4.7-fast\ngrok-4.7 - Requires upgrade')])
    assert.equal((await grok.inspect(cb)).ready,false);
  fs.writeFileSync(cli,`#!/bin/sh
test -z "$CURSOR_API_KEY$XAI_API_KEY" || exit 1
case "$1" in
  --version) echo 2026.05.24 ;;
  --help) echo '${help}' ;;
  status) echo '${JSON.stringify(auth)}' ;;
  about) echo '${JSON.stringify(pro)}' ;;
  models) echo '${models}' ;;
  *) exit 5 ;;
esac`,{mode:0o700});
  const [entry]=await probe(home,{grok:cli});
  assert.ok(entry.ready);assert.equal(entry.model,'grok-4.6');
  assert.equal(grok.modelFor(models+'\ngrok-4-7 - Grok 4.7'),'grok-4-7');
  assert.equal(grok.modelFor('  • grok-4.7-high - Grok 4.7 High\ngrok-4.7-medium - Grok 4.7 Medium\ngrok-4.7-fast - Grok'), 'grok-4.7-medium');
  assert.equal(grok.modelFor('grok-4.7 - Grok',true),'grok-4.7[effort=medium,fast=false]');
  assert.equal(grok.modelFor('other - Grok 4.7\ngrok-4.7-fast - Fast\ngrok-4.7-max - Max'),undefined);
  assert.throws(()=>grok.invocation('auto',home),/verified/);
  assert.throws(()=>grok.invocation('grok-4.7[fast=true]',home),/verified/);
  const task=grok.invocation(entry.model,home);
  try{
    assert.deepEqual(task.args,['--print','--mode','ask','--sandbox','enabled','--output-format','json','--model',entry.model,'--workspace',task.cwd,'--trust']);
    assert.equal(fs.statSync(task.cwd).mode&0o077,0);
    assert.deepEqual(fs.readdirSync(task.cwd),['.cursor']);
    const rules=JSON.parse(fs.readFileSync(path.join(task.cwd,'.cursor','cli.json'))).permissions;
    assert.deepEqual(rules,{allow:[],deny:['Read(**)','Write(**)','Shell(**)','WebFetch(**)']});
    assert.match(runnerError('grok','Workspace Trust Required',1).message,/isolated workspace/);
    assert.equal(grok.answer('{"type":"result","is_error":false,"result":"PASS"}',entry.model,runnerError),'PASS');
    assert.throws(()=>grok.answer('{"type":"result","is_error":true,"result":"usage limit"}',entry.model,runnerError),e=>e.limitRunner==='grok');
    assert.throws(()=>grok.answer('{"type":"result","is_error":false,"model":"auto","result":"OK"}',entry.model,runnerError));
  } finally {task.cleanup();}
  assert.equal(fs.existsSync(task.cwd),false);
});

const leadProject={project:'spin-alpha',text:'Decide if the release is ready.'};
const teamRequest={lead:leadProject,items:['Assess the API risk','Draft the launch email'].map(text=>({text,project:leadProject.project}))};
test('project lead receives verified bounded reports from scoped subagents and uses an approved limit handoff',async t=>{
  const sent=[];
  const {app,call,capture}=await fixture(t,async (provider,input,cwd,signal,model)=>{
    const {brief}=JSON.parse(input.split('\n').at(-1));
    sent.push({provider,brief,model});
    if(sent.length===1)throw require('../scripts/lib/daily-workers').runnerError(provider,'usage limit',1);
    if(input.includes('internal reviewer'))return 'PASS\nSupported by evidence';
    return brief.objective===leadProject.text?'Release is pending QA':brief.objective+' '+('x'.repeat(950))+'PRIVATE TAIL';
  });
  await app.probe(async()=>['codex','claude','grok'].map(key=>({key,ready:true,model:key==='grok'?'grok-4.7':undefined})));
  call('update',{id:capture('Studio confidential'),pin:true});
  call('routing',{project:leadProject.project,policy:{lead:'claude',engineering:'grok'}});
  assert.equal(call('ask',{text:'Review Studio API'}).items[0].route.writer,'codex');
  const rows=call('previewPlan',teamRequest);
  assert.deepEqual(rows.map(x=>x.route.writer),['grok','claude','claude']);
  const teams=rows.map(({route})=>({writer:route.writer,reviewer:route.reviewer}));
  teams[0].fallback='claude';
  const request={...preview(call,teamRequest),action:'start',teams};
  call('limit',{limit:5});
  assert.throws(()=>call('commitPlan',request),/Not enough starts/);
  call('limit',{limit:8});
  const start=call('commitPlan',request);
  assert.equal(start.reserved,6);
  for(let i=0;i<18;i++)await tick();
  const end=app.status(),lead=end.cards.find(c=>c.id===start.selected);
  assert.deepEqual(sent.map(x=>x.provider),['grok','claude','codex','claude','codex','claude','codex']);
  assert.equal(sent[0].model,'grok-4.7');
  assert.ok(sent.every(x=>!JSON.stringify(x).includes('Studio confidential')));
  assert.doesNotMatch(sent[3].brief.reference,/API risk/);
  assert.match(sent[5].brief.reference,/API risk[\s\S]*launch email/);
  assert.doesNotMatch(sent[5].brief.reference,/PRIVATE TAIL/);
  assert.equal(lead.status,'review');assert.equal(lead.draft,'Release is pending QA');
  assert.equal(end.cards.filter(c=>c.leadId===lead.id&&c.filed).length,2);
  assert.equal(end.reserved,0);assert.equal(call('owner').needReview,1);
  assert.doesNotMatch(JSON.stringify(call('navigator')),/PRIVATE TAIL/);
});
test('project lead never dispatches on mixed scopes, interruption or a failed specialist',async t=>{
  const {app,call}=await fixture(t,async()=>{throw Error('No verified result');});
  assert.throws(()=>call('previewPlan',{...teamRequest,lead:{...leadProject,project:'spin-studio'}}),/one project/);
  const request={...preview(call,teamRequest),action:'start'};
  call('pause',{pause:true});
  const start=call('commitPlan',request);
  assert.throws(()=>call('run',{id:start.selected}),/Stop the run/);
  call('stop',{id:start.selected});
  assert.equal(app.status().reserved,0);
  assert.equal(app.status().used,0);
  const req={...teamRequest,lead:{...leadProject,text:'Should we ship?'}};
  const lead=call('commitPlan',{...preview(call,req),action:'start'}).selected;
  call('pause',{pause:false});
  for(let i=0;i<8;i++)await tick();
  assert.equal(app.status().cards.find(c=>c.id===lead).status,'blocked');
  assert.equal(app.status().used,2);
  assert.throws(()=>call('brief',{id:lead}),/verify specialist/);
});

async function fileProject(t,execute) {
  const {execFileSync}=require('node:child_process');
  const f=await fixture(t,execute);
  const dir=f.app.status().projects.find(p=>p.id==='spin-alpha').dir;
  const git=(...args)=>execFileSync(fs.existsSync('/Library/Developer/CommandLineTools/usr/bin/git')?'/Library/Developer/CommandLineTools/usr/bin/git':'git',
    ['-c','user.name=Fixture','-c','user.email=test@localhost.invalid','-c','commit.gpgSign=false',...args],
    {cwd:dir,encoding:'utf8',env:{PATH:'/usr/bin:/bin',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null'}}).trim();
  git('init','-q','-b','main');
  fs.writeFileSync(path.join(dir,'title.txt'),'Today\nBlue sky\n');
  fs.writeFileSync(path.join(dir,'other.txt'),'Unrelated file\n');
  git('add','title.txt','other.txt');git('commit','-qm','Fixture');
  fs.writeFileSync(path.join(dir,'other.txt'),'Owner staged work\n');git('add','other.txt');
  const hook=path.join(dir,'.git','hooks','reference-transaction');
  fs.writeFileSync(hook,'#!/bin/sh\nexit 1\n',{mode:0o700});
  const req={project:'spin-alpha',file:'title.txt',text:'Change the color to green',writer:'codex',reviewer:'claude'};
  await f.app.probe(async()=>['codex','claude','grok'].map(key=>({key,ready:true})));
  const preview=JSON.stringify(f.call('previewChange',req).packet);
  return {...f,dir,git,req:{...req,preview}};
}
const replacement=JSON.stringify({before:'Blue sky',after:'Green sky'});
test('file change creates one verified branch and leaves the checkout, hooks, HEAD and owner index untouched',async t=>{
  const prompts=[];
  const {app,call,git,req,dir}=await fileProject(t,async(provider,input)=>{
    prompts.push(input);
    return provider==='codex'?replacement:'PASS\nThe heading matches the requested color.';
  });
  const prior=git('rev-parse','HEAD'),index=git('diff','--cached');
  assert.throws(()=>call('startChange',{...req,reviewer:'codex'}),/different subscription/);
  assert.throws(()=>call('startChange',{...req,fallback:'pair'}),/third account/);
  assert.throws(()=>call('startChange',{...req,text:'Change the color to red'}),/Context changed/);
  assert.equal(app.status().cards.length,0);
  call('startChange',{...req,stageOnPass:true});
  for(let i=0;i<8;i++)await tick();
  const c=app.status().cards[0];
  assert.equal(c.status,'done',c.reason);
  assert.equal(app.status().used,2);
  assert.ok(prompts.every(x=>x.includes('Blue sky')&&!x.includes('Owner staged work')&&!x.includes(dir)));
  assert.equal(git('rev-parse','HEAD'),prior);
  assert.equal(git('diff','--cached'),index);
  assert.equal(git('show',c.delivery.branch+':title.txt'),'Today\nGreen sky');
  assert.equal(git('diff','--name-only',prior,c.delivery.branch),'title.txt');
  assert.equal(fs.readFileSync(path.join(dir,'title.txt'),'utf8'),'Today\nBlue sky\n');
  assert.throws(()=>call('deliverChange',{id:c.id,mission:c.mission}),/already/);
  const nav=JSON.stringify(call('navigator'));
  assert.match(nav,/Local branch/);assert.doesNotMatch(nav,/Blue sky|Green sky/);
});
test('file change rejects links, ambiguous replacements, stale files and missing receipts',async t=>{
  const {app,call,dir,git,req,home}=await fileProject(t,async p=>p==='codex'?replacement:'PASS\nMatches.');
  fs.symlinkSync(path.join(dir,'title.txt'),path.join(dir,'linked.txt'));
  for(const file of ['linked.txt','../title.txt','other.txt','.env','api.key','.git/config'])
    assert.throws(()=>call('previewChange',{...req,file}));
  const changes=require('../scripts/lib/daily-changes');
  assert.throws(()=>changes.edit({text:'Blue sky Blue sky'},replacement),/exactly once/);
  assert.throws(()=>changes.edit({text:'Blue sky'},'{"before":"Blue sky","after":"green","file":"other.txt"}'));
  call('startChange',req);
  for(let i=0;i<8;i++)await tick();
  const {id,mission,status}=app.status().cards[0];
  assert.equal(status,'review');
  fs.writeFileSync(path.join(dir,'title.txt'),'Owner edits\n');
  assert.throws(()=>call('deliverChange',{id,mission}),/local changes/);
  fs.writeFileSync(path.join(dir,'title.txt'),'Today\nBlue sky\n');
  const jobs=path.join(home,'org','jobs');
  fs.unlinkSync(path.join(jobs,fs.readdirSync(jobs)[0]));
  assert.throws(()=>call('deliverChange',{id,mission}),/evidence/);
  assert.equal(git('branch','--list','spin/*'),'');
});
test('an interrupted review resumes the exact draft after restart without repeating the writer',async t=>{
  const {app,call,capture,run,home,org}=await fixture(t,async provider=>provider==='omp'?'Original draft':new Promise(()=>{}));
  const id=capture('Check the heading');run(id);
  for(let i=0;i<4;i++)await tick();
  assert.equal(app.status().cards[0].phase,'qa');app.close();
  const requests=[];
  const restored=session({home,org,execute:async(provider,input)=>{requests.push([provider,input]);return 'PASS\nMatches the supplied heading.';}});
  t.after(()=>restored.close());
  await restored.probe(async()=>['codex','claude'].map(key=>({key,ready:true})));
  const brief=restored.command({op:'brief',id}).packet;
  assert.equal(brief.reviewDraft,'Original draft');
  assert.equal(requests.length,0);
  restored.command({op:'run',id,writer:'codex',reviewer:'claude',preview:JSON.stringify(brief)});
  for(let i=0;i<4;i++)await tick();
  assert.equal(requests.length,1);
  assert.equal(requests[0][0],'claude');assert.match(requests[0][1],/Original draft/);
  assert.equal(restored.status().cards[0].status,'review');
});
test('Navigator only opens explicit registered projects with a matching scope and no agent starts',async t=>{
  const {call,app}=await fixture(t,async()=>assert.fail('Unexpected agent start'));
  const ask=(text,project='auto')=>call('ask',{text,project});
  assert.deepEqual(ask('Open Alpha in Grok Build'),{mode:'desktop',project:'spin-alpha',app:'Cursor'});
  assert.equal(ask('Show Studio in Finder.','spin-studio').app,'Finder');
  assert.equal(ask('Open Alpha in Cursor').app,'Cursor');
  assert.notEqual(ask('Open Alpha in Cursor','spin-studio').mode,'desktop');
  for(const prompt of ['Open /tmp/alpha in Cursor','Show Studio in Finder and close it','Open Alpha in Cursor\nRun tests'])
    assert.notEqual(ask(prompt).mode,'desktop');
  assert.equal(app.status().used,0);
});
test('a team can opt into a single bounded lead excerpt in future same-project briefs and remove it',async t=>{
  const {call,app}=await fixture(t,async(_,input)=>{
    if(input.includes('internal reviewer'))return 'PASS\nConsistent with the requested decision.';
    const {brief}=JSON.parse(input.split('\n').at(-1));
    return brief.objective===leadProject.text?'Hold launch until QA. '+'q'.repeat(700)+'TAIL':'Specialist-only detail';
  });
  await app.probe(async()=>['codex','claude'].map(key=>({key,ready:true})));
  const start=call('commitPlan',{...preview(call,teamRequest),reviewer:'claude',action:'start',autoFile:true,rememberLead:true});
  for(let i=0;i<18;i++)await tick();
  const brief=project=>call('previewPlan',{items:[{text:'Prepare next steps',project} ]})[0].packet;
  const note=brief('spin-alpha').leadNote;
  assert.match(note.text,/Hold launch/);assert.ok(note.text.length<=600);
  assert.doesNotMatch(note.text,/TAIL|Specialist-only/);
  assert.equal(brief('spin-studio').leadNote,undefined);
  assert.equal(call('department',{project:'spin-alpha'}).leadNote.id,start.selected);
  assert.throws(()=>call('forgetLead',{id:start.selected,project:'spin-studio'}),/changed/);
  call('forgetLead',{id:start.selected,project:'spin-alpha'});
  assert.equal(brief('spin-alpha').leadNote,undefined);
  assert.equal(app.status().used,6);
});
test('saved teams use zero starts, refresh evidence after restart and survive a refused launch',async t=>{
  const execute=async()=>assert.fail('A saved team must not launch automatically');
  const {app,home,org,call}=await fixture(t,execute);
  const project=leadProject.project,keys=['readme'];
  const doc=path.join(app.status().projects.find(p=>p.id===project).dir,'README.md');
  fs.writeFileSync(doc,'Original plan');
  const {version}=call('department',{project,keys});
  const request={lead:leadProject,items:teamRequest.items.map(item=>({...item,contextRequest:{project,keys,version}}))};
  call('limit',{limit:5});
  const saved=call('commitPlan',{...preview(call,request),action:'save'});
  assert.equal(saved.reserved,0);assert.equal(saved.used,0);assert.equal(saved.cards.length,0);
  const {id}=saved.savedTeams[0];
  app.close();fs.writeFileSync(doc,'New project evidence');
  const restored=session({home,org,execute});t.after(()=>restored.close());
  const cmd=(op,body)=>restored.command({op,...body});
  await restored.probe(async()=>['codex','claude'].map(key=>({key,ready:true})));
  const reopened=cmd('savedTeam',{id}),plan=preview(cmd,reopened);
  assert.match(plan.preview,/New project evidence/);assert.doesNotMatch(plan.preview,/Original plan/);
  assert.equal(reopened.items[1].text,request.items[1].text);
  assert.throws(()=>cmd('commitPlan',{...plan,action:'start'}),/Not enough starts/);
  assert.equal(restored.status().savedTeams[0].id,id);
  const edited=cmd('commitPlan',{...plan,action:'save'});
  assert.equal(edited.savedTeams.length,1);
  assert.throws(()=>cmd('savedTeam',{id}),/changed/);
  const latest=edited.savedTeams[0].id;
  cmd('limit',{limit:6});cmd('pause',{pause:true});
  const start=cmd('commitPlan',{...preview(cmd,cmd('savedTeam',{id:latest})),action:'start',reviewer:'claude'});
  assert.equal(start.reserved,6);assert.equal(start.used,0);assert.equal(start.savedTeams.length,0);
});

async function managedProject(t,execute) {
  const f=await fileProject(t,execute);
  const {git,dir,home,org}=f;
  git('config','--local','user.name','example');
  git('config','--local','user.email','1+example@users.noreply.github.com');
  fs.mkdirSync(path.join(org,'ceo/runs'),{recursive:true});
  fs.writeFileSync(path.join(org,'ceo/runs/STOP'),'');
  const entry={id:'alpha',name:'Alpha',goal:'Clarity',dir,base:git('rev-parse','HEAD'),task:'shade',
    file:'title.txt',text:'Add the word clear before sky',insert:'clear',author:'example',email:'1+example@users.noreply.github.com'};
  const save=changes=>fs.writeFileSync(path.join(home,'portfolio.json'),
    JSON.stringify({enabled:true,schema:1,projects:[{...entry,...changes}]}),{mode:0o600});
  save({});
  return {...f,save};
}
test('portfolio runs once, preserves writer on malformed QA and reports a verified branch',async t=>{
  const calls=[];
  const {app,call,git,home}=await managedProject(t,async provider=>{
    calls.push(provider);
    if(provider==='codex')return JSON.stringify({before:'Blue sky',after:'Blue clear sky'});
    return calls.length===2?'unknown':'PASS\nOnly the requested word was inserted.';
  });
  app.portfolioTick();
  for(let i=0;i<18;i++)await tick();
  app.portfolioTick();
  const row=call('owner').portfolio.rows[0];
  assert.equal(row.status,'Branch ready',JSON.stringify(row));
  assert.equal(row.receipts.length,2);
  assert.equal(git('show',row.commit+':title.txt'),'Today\nBlue clear sky');
  assert.equal(git('show','HEAD:title.txt'),'Today\nBlue sky');
  assert.deepEqual(calls,['codex','claude','claude']);
  assert.equal(JSON.parse(fs.readFileSync(path.join(home,'portfolio-report.json'))).portfolio.rows[0].commit,row.commit);
});
test('portfolio blocks held, paused and stale targets and refuses collateral edits despite QA pass',async t=>{
  const {app,call,save,git}=await managedProject(t,async provider=>provider==='codex'?
    JSON.stringify({before:'Today\nBlue sky',after:'Tomorrow\nBlue clear sky'}):'PASS\nLooks good.');
  save({hold:'Hold'});app.portfolioTick();
  assert.equal(call('owner').portfolio.rows[0].status,'Held');
  save({base:'a'.repeat(40)});app.portfolioTick();
  call('portfolioPause',{pause:true});save({});app.portfolioTick();
  assert.equal(app.status().used,0);
  call('portfolioPause',{pause:false});
  for(let i=0;i<10;i++)await tick();
  assert.equal(app.status().cards[0].status,'review');
  assert.match(app.status().cards[0].reason,/single insertion/);
  assert.equal(git('branch','--list','spin/*'),'');
});
test('executive review summarizes once per outcome and excludes project sources',async t=>{
  const requests=[];
  const {app,home}=await managedProject(t,async(provider,input)=>{
    requests.push(input);
    if(input.startsWith('You are the portfolio CEO'))return 'Check the local branch.';
    return provider==='codex'?JSON.stringify({before:'Blue sky',after:'Blue clear sky'}):'PASS\nCorrect insertion.';
  });
  const file=path.join(home,'portfolio.json');
  fs.writeFileSync(file,JSON.stringify({...JSON.parse(fs.readFileSync(file)),executiveReview:true}));
  app.portfolioTick();
  for(let i=0;i<15;i++)await tick();
  app.portfolioTick();
  assert.equal(requests.length,3);
  assert.doesNotMatch(requests[2],/Blue sky|Blue clear sky|noreply|Owner staged/);
  assert.equal(app.status().portfolio.summary,'Check the local branch.');
});
test('an open-ended portfolio change needs a separate decision after review',async t=>{
  const {app,call,save,git}=await managedProject(t,async provider=>provider==='codex'?replacement:'PASS\nThe color changed.');
  save({insert:undefined,text:'Make the sky green'});
  app.portfolioTick();
  for(let i=0;i<12;i++)await tick();
  const c=app.status().cards[0];
  assert.equal(c.status,'review');
  assert.equal(git('branch','--list','spin/*'),'');
  call('deliverChange',{id:c.id,mission:c.mission});
  assert.ok(app.status().cards[0].delivery);
});
test('linked worktrees require reciprocal Git metadata',async t=>{
  const {dir,git}=await fileProject(t,async()=>{});
  const changes=require('../scripts/lib/daily-changes');
  const linked=path.join(path.dirname(dir),'linked');
  git('-c','core.hooksPath=/dev/null','worktree','add','--detach',linked,'HEAD');
  assert.equal(changes.snapshot({dir:linked},'title.txt').text,'Today\nBlue sky\n');
  const other=path.join(path.dirname(dir),'other');
  fs.mkdirSync(other);
  fs.copyFileSync(path.join(linked,'.git'),path.join(other,'.git'));
  assert.throws(()=>changes.snapshot({dir:other},'title.txt'),/registered Git worktree/);
});
test('goal analysis requires a unique source quote and a separate review, never stages its own work',async t=>{
  const calls=[];
  const {app,save,git}=await managedProject(t,async (runner,input)=>{
    calls.push(runner);
    if(calls.length===1)return JSON.stringify({quote:'Blue sky',issue:'The published palette describes the wrong color.',task:'Use green in the heading.',check:'Heading says Green sky.'});
    return runner==='codex'?replacement:'PASS\nThe requested phrase is present.';
  });
  save({insert:undefined,scout:true,text:'Investigate palette consistency.'});
  app.portfolioTick();
  for(let i=0;i<17;i++)await tick();
  const c=app.status().cards[0];
  assert.equal(c.status,'review');
  assert.match(c.text,/Heading says Green sky/);
  assert.equal(git('branch','--list','spin/*'),'');
  assert.deepEqual(calls,['codex','codex','claude']);
});

test('continuous company plan counts starts beyond saved limit and restores the preference on opt out',async t=>{
  const {app,call,home}=await managedProject(t,async provider=>provider==='codex'?
    JSON.stringify({before:'Blue sky',after:'Blue clear sky'}):'PASS\nOnly the requested word was inserted.');
  call('limit',{limit:1});
  const file=path.join(home,'portfolio.json');
  const plan=JSON.parse(fs.readFileSync(file));
  fs.writeFileSync(file,JSON.stringify({...plan,continuous:true}));
  assert.equal(app.status().limit,null);
  app.portfolioTick();
  for(let i=0;i<18;i++)await tick();
  assert.equal(app.status().used,2);
  assert.equal(call('owner').portfolio.rows[0].status,'Branch ready');
  assert.equal(call('owner').portfolio.tally.limit,null);
  fs.writeFileSync(file,JSON.stringify(plan));
  assert.equal(app.status().limit,1);
});
