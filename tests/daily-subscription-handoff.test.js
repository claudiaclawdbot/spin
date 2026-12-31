'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {session}=require('../scripts/lib/daily');
const {portfolioProviders,availableSubscriptions}=require('../scripts/lib/daily-routing');
const {runnerError}=require('../scripts/lib/daily-workers');
const turns=async()=>{ for(let i=0;i<18;i++)await new Promise(r=>setImmediate(r)); };
const draft=JSON.stringify({before:'Title',after:'Clear title'});
const pass='PASS\nReplaced the one heading only.';
const providers=['codex','claude','grok'];
const accounts=providers.map(key=>({key,ready:true,model:key==='grok'?'grok-4.7-medium':undefined}));
async function setup(t,execute,options={}){
  const root=fs.realpathSync(fs.mkdtempSync(path.join(require('os').tmpdir(),'spin-route-')));
  const dir=path.join(root,'alpha'),org=path.join(root,'org'),home=path.join(root,'profile');
  fs.mkdirSync(path.join(org,'ceo/runs'),{recursive:true});
  fs.mkdirSync(home);fs.mkdirSync(dir);
  fs.writeFileSync(path.join(org,'ceo/runs/STOP'),'');
  fs.writeFileSync(path.join(org,'OMP_HARNESS.json'),JSON.stringify({projects:{alpha:{code_path:dir}}}));
  const git=(...args)=>execFileSync(fs.existsSync('/Library/Developer/CommandLineTools/usr/bin/git')?'/Library/Developer/CommandLineTools/usr/bin/git':'git',
    args,{cwd:dir,encoding:'utf8',env:{PATH:'/usr/bin:/bin',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null'}}).trim();
  git('init','-q','-b','main');git('config','user.name','example');git('config','user.email','1+example@users.noreply.github.com');
  fs.writeFileSync(path.join(dir,'title.txt'),'Title\n');
  git('add','title.txt');git('commit','-qm','Fixture');
  const spec={id:'alpha',name:'Alpha',dir,base:git('rev-parse','HEAD'),goal:'Make copy clear',task:'clarity',text:'Clarify title',
    file:'title.txt',author:'example',email:'1+example@users.noreply.github.com'};
  const config={schema:1,providers,grokIncludedOnlyConfirmed:true,enabled:true,projects:[spec],...options};
  fs.writeFileSync(path.join(home,'portfolio.json'),JSON.stringify(config),{mode:0o600});
  const open=async()=>{
    const app=session({home,org,execute,preview:options.preview});await app.probe(async()=>accounts);
    t.after(()=>app.close());return app;
  };
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  return {app:await open(),home,open,dir};
}
test('private plan only enables verified subscription routes and excludes unconfirmed overages',()=>{
  assert.deepEqual(portfolioProviders({providers}),['codex','claude']);
  assert.deepEqual(portfolioProviders({providers:['omp','codex']}),[]);
  assert.deepEqual(availableSubscriptions([...accounts.slice(0,2),{key:'grok',ready:true}],{codex:{}},providers),['claude']);
  assert.equal(runnerError('codex','out of credits',1).retryAt,undefined);
  assert.ok(Date.parse(runnerError('grok','429',1).retryAt)>Date.now());
});
for(const fail of ['codex','claude']){
  test('exact '+fail+' stage resumes on Grok and preserves independent review',async t=>{
    const calls=[];
    const {app}=await setup(t,async(provider,input,cwd,signal,model)=>{
      calls.push({provider,input,model});
      if(provider===fail)throw runnerError(provider,'session limit',1);
      return input.includes('internal reviewer')?pass:draft;
    });
    app.portfolioTick();await turns();
    assert.deepEqual(calls.map(c=>c.provider),fail==='codex'?['codex','grok','claude']:['codex','claude','grok']);
    const replacement=calls.find(c=>c.provider==='grok');
    assert.equal(replacement.model,'grok-4.7-medium');
    assert.equal(replacement.input,calls.find(c=>c.provider===fail).input);
    assert.equal(app.status().cards[0].phase,'accepted');
    assert.equal(app.status().portfolio.rows[0].receipts.length,2);
    assert.ok(app.status().holds[fail].retryAt);
  });
}
test('a review blocked by two limits waits across restart, then uses the verified draft only',async t=>{
  const calls=[];
  const {app,open}=await setup(t,async(provider,input)=>{
    calls.push({provider,input});
    if(provider==='codex')return draft;
    if(calls.length<=3)throw runnerError(provider,'weekly limit',1);
    return pass;
  });
  app.portfolioTick();await turns();
  assert.equal(app.status().cards[0].status,'blocked');
  app.close();
  const restored=await open();
  restored.portfolioTick();await turns();
  assert.equal(calls.length,3);
  restored.command({op:'releaseHold',key:'claude'});
  restored.portfolioTick();await turns();
  assert.deepEqual(calls.map(x=>x.provider),['codex','claude','grok','claude']);
  assert.equal(calls[3].input,calls[1].input);
  assert.equal(restored.status().cards[0].phase,'accepted');
});
test('an unconfirmed Grok plan blocks when a human-only billing hold prevents review',async t=>{
  const calls=[];
  const {app}=await setup(t,async provider=>{
    calls.push(provider);
    if(provider==='codex')return draft;
    throw runnerError(provider,'out of credits',1);
  },{grokIncludedOnlyConfirmed:false});
  app.portfolioTick();await turns();app.portfolioTick();await turns();
  assert.deepEqual(calls,['codex','claude']);
  assert.equal(app.status().cards[0].status,'blocked');
  assert.equal(app.status().holds.claude.retryAt,undefined);
});
test('automatic quota retries stop after two attempts per role even after further ticks',async t=>{
  const calls=[];
  const {app}=await setup(t,async provider=>{
    calls.push(provider);
    const error=runnerError(provider,'429',1);
    error.retryAt=new Date(Date.now()-1000).toISOString();
    throw error;
  },{providers:['codex','claude']});
  app.portfolioTick();await turns();
  for(let i=0;i<5;i++){app.portfolioTick();await turns();}
  assert.equal(calls.length,4);
  assert.equal(calls.filter(x=>x==='codex').length,2);
  assert.equal(calls.filter(x=>x==='claude').length,2);
  assert.equal(app.status().cards[0].status,'blocked');
});
test('resume rejects changed source and missing writer receipt even after quota clears',async t=>{
  const calls=[];
  const {app,dir,home}=await setup(t,async provider=>{
    calls.push(provider);
    if(provider==='codex')return draft;
    throw runnerError(provider,'weekly limit',1);
  },{providers:['codex','claude']});
  app.portfolioTick();await turns();
  const writer=app.status().portfolio.rows[0].receipts[0];
  fs.writeFileSync(path.join(dir,'title.txt'),'Altered\n');
  app.command({op:'releaseHold',key:'claude'});
  app.portfolioTick();await turns();
  assert.equal(calls.length,2);
  fs.writeFileSync(path.join(dir,'title.txt'),'Title\n');
  fs.unlinkSync(path.join(home,'org/jobs',writer+'.outcome.json'));
  app.portfolioTick();await turns();
  assert.equal(calls.length,2);
  assert.equal(app.status().cards[0].status,'blocked');
});
test('continuous review honors provider cooldowns across restart and reuses one verified writer',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.UTC(2026,0,1)});
  const calls=[];
  const {app,open}=await setup(t,async(provider,input)=>{
    calls.push({provider,input});
    if(provider==='codex')return draft;
    if(calls.length<4)throw runnerError(provider,'rate_limit_exceeded. Retry-After: 60',1);
    return pass;
  },{continuous:true,grokIncludedOnlyConfirmed:false});
  app.portfolioTick();await turns();
  assert.equal(calls.length,2);
  app.close();
  const restored=await open();
  t.mock.timers.tick(59000);
  restored.portfolioTick();await turns();
  assert.equal(calls.length,2);
  t.mock.timers.tick(1000);
  restored.portfolioTick();await turns();
  assert.equal(calls.length,3);
  assert.equal(Date.parse(restored.status().holds.claude.retryAt)-Date.now(),120000);
  t.mock.timers.tick(120000);
  restored.portfolioTick();await turns();
  assert.deepEqual(calls.map(x=>x.provider),['codex','claude','claude','claude']);
  assert.equal(calls[1].input,calls[3].input);
  assert.equal(restored.status().cards[0].phase,'accepted');
});
test('continuous restart resumes an interrupted reviewer but never repeats a completed draft',async t=>{
  const calls=[];
  const {app,open}=await setup(t,async(provider,input)=>{
    calls.push({provider,input});
    if(provider==='codex')return draft;
    if(calls.length===2)return new Promise(()=>{});
    return pass;
  },{continuous:true,grokIncludedOnlyConfirmed:false});
  app.portfolioTick();await turns();
  assert.equal(app.status().cards[0].status,'running');
  app.close();
  const restored=await open();
  restored.portfolioTick();await turns();
  assert.deepEqual(calls.map(x=>x.provider),['codex','claude','claude']);
  assert.equal(calls[1].input,calls[2].input);
  assert.equal(restored.status().cards[0].phase,'accepted');
});
test('explicit provider delays take precedence and billing remains a manual hold',t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.UTC(2026,0,1)});
  const delay=text=>Date.parse(runnerError('codex',text,1).retryAt)-Date.now();
  assert.equal(delay('rate_limit_exceeded. Retry-After: 137'),137000);
  assert.equal(delay('usage_limit. Please try again in 2h 5m 3s.'),7503000);
  assert.equal(delay('429 reset_at: 2026-01-01T02:00:00Z'),7200000);
  assert.equal(runnerError('claude','429 insufficient_quota',1).retryAt,undefined);
});

test('two subscriptions switch writers on quota, park the draft and resume independent QA',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.UTC(2026,0,1)});
  const calls=[];
  const {app,open}=await setup(t,async(provider,input)=>{
    calls.push(provider);
    if(calls.length===1)throw runnerError(provider,'rate limit. Retry-After: 90',1);
    return input.includes('internal reviewer')?pass:draft;
  },{continuous:true,grokIncludedOnlyConfirmed:false});
  app.portfolioTick();await turns();
  assert.deepEqual(calls,['codex','claude']);
  assert.equal(app.status().cards[0].status,'blocked');
  app.close();
  const resumed=await open();
  resumed.portfolioTick();await turns();
  assert.deepEqual(calls,['codex','claude']);
  t.mock.timers.tick(91000);
  resumed.portfolioTick();await turns();
  assert.deepEqual(calls,['codex','claude','codex']);
  assert.equal(resumed.status().cards[0].phase,'accepted');
});

test('Whirlhouse runs just the highest priority assignment while paused and keeps the receipt',async t=>{
  const calls=[];
  const {app,home}=await setup(t,async key=>{
    calls.push(key);
    return calls.length===1?draft:pass;
  },{preview:true});
  const file=path.join(home,'portfolio.json'),config=JSON.parse(fs.readFileSync(file));
  // The two entries use distinct registered roots and identical commits.
  const second={...config.projects[0],id:'beta',name:'Beta',score:100};
  second.dir=path.join(path.dirname(second.dir),'beta');
  fs.cpSync(config.projects[0].dir,second.dir,{recursive:true});
  config.projects.push(second);
  const registry=path.join(home,'../org/OMP_HARNESS.json');
  fs.writeFileSync(registry,JSON.stringify({projects:{alpha:{code_path:config.projects[0].dir},beta:{code_path:second.dir}}}));
  fs.writeFileSync(file,JSON.stringify(config));
  app.command({op:'pause',pause:true});
  const board=app.command({op:'refresh'});
  assert.equal(board.portfolio.rows[0].project,'beta');
  const key=board.preview.next;
  assert.ok(key);
  assert.throws(()=>app.command({op:'runOne',key:'stale'}),/plan changed/);
  app.command({op:'runOne',key});
  assert.throws(()=>app.command({op:'runOne',key}),/plan changed/);
  await turns();app.portfolioTick();await turns();
  assert.deepEqual(calls,['codex','claude']);
  assert.equal(app.paused(),true);
  assert.equal(app.status().cards.length,1);
  assert.equal(app.status().cards[0].status,'review');
  assert.equal(app.status().portfolio.rows[0].receipts.length,2);
  assert.equal(app.status().portfolio.rows[1].status,'Planned');
  assert.notEqual(app.status().preview.next,key);
});
test('Whirlhouse respects standby and cannot restart a stopped analyst or expand a single run',async t=>{
  let completions=0;
  const {app,home}=await setup(t,async(key,input,root,signal)=>{
    completions++;
    return new Promise(resolve=>signal.addEventListener('abort',()=>resolve('{"skip":true}')));
  },{preview:true,grokIncludedOnlyConfirmed:false,continuous:true});
  const file=path.join(home,'portfolio.json'),config=JSON.parse(fs.readFileSync(file));
  config.projects[0].scout=true;
  fs.writeFileSync(file,JSON.stringify(config));
  app.command({op:'pause',pause:true});
  const board=app.status();
  assert.equal(board.runners.find(r=>r.key==='grok').ready,false);
  app.command({op:'runOne',key:board.preview.next});
  assert.equal(completions,1);
  assert.throws(()=>app.command({op:'pause',pause:false}),/stop the current/);
  app.command({op:'stopOnce'});
  await turns();
  app.portfolioTick();
  assert.equal(app.status().preview.once,undefined);
  assert.equal(app.paused(),true);
  assert.equal(completions,1);
  assert.deepEqual(app.status().cards,[]);
});
test('a failed scout needs an explicit recovery and passes only the original brief to a new writer',async t=>{
  const calls=[];
  const {app,home}=await setup(t,async(key,prompt)=>{
    calls.push([key,prompt]);
    return ['unusable untrusted suggestion',draft,pass][calls.length-1];
  },{preview:true});
  const file=path.join(home,'portfolio.json'),config=JSON.parse(fs.readFileSync(file));
  config.projects[0].scout=true;
  fs.writeFileSync(file,JSON.stringify(config));
  app.command({op:'pause',pause:true});
  const key=app.status().preview.next;
  app.command({op:'runOne',key});
  await turns();
  assert.equal(app.status().portfolio.rows[0].status,'Analysis needs review');
  assert.throws(()=>app.command({op:'runOne',key}),/saved goal/);
  assert.equal(calls.length,1);
  app.command({op:'runOne',key,recover:true});
  await turns();
  assert.deepEqual(calls.map(c=>c[0]),['codex','codex','claude']);
  assert.match(calls[1][1],/Make copy clear Clarify title/);
  assert.doesNotMatch(calls[1][1],/untrusted suggestion/);
  assert.equal(app.status().cards[0].status,'review');
  assert.equal(app.paused(),true);
});
